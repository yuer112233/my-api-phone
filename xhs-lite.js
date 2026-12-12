/* xhs-lite.js —— 小红书 Lite（真实内容 · 聊天里直接可用）
 *
 * 工作方式对齐 SullyOS 的「实时感知 → 小红书」：
 *   ① 设置里贴一次 Cookie，点「测试连接」确认登录；
 *   ② 聊天时你说「帮我去小红书搜 xxx」，角色会真的去搜，再按人设回你；
 *   ③ 你发一条小红书链接，角色会先读这篇笔记再回应。
 * 桥接协议：POST <地址>/api/<命令>，自定义请求头 x-xhs-cookie 携带 Cookie。
 * 上游内容层参考 MIT 项目 cv-cat/Spider_XHS；本文件不内置假数据冒充真实结果。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id), esc = (s) => escapeHtml(String(s == null ? '' : s));
    const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
    const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const hasKey = () => { try { return typeof API_KEY !== 'undefined' && !!API_KEY; } catch (e) { return false; } };
    const DEFAULT_URL = 'https://proxy.friedsully.com/api';
    const KEY = 'xhsLiteCache';
    let busy = false, statusText = '';
    let pending = null;               // 本轮聊天要用的小红书上下文（只注入一次）

    const g = (k, d) => { try { const v = store.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
    function cfg() {
        let cookie = String(g('xhsLiteCookie', '') || '').trim();
        if (!cookie) {   // 旧版存在 App 里的 Cookie 自动搬过来，不用重贴
            const old = String(g('xhsCookie', '') || '').trim();
            if (old) { cookie = old; try { store.setItem('xhsLiteCookie', old); } catch (e) {} }
        }
        return {
            url: String(g('xhsLiteUrl', DEFAULT_URL) || DEFAULT_URL).trim().replace(/\/+$/, ''),
            cookie: cookie,
            on: g('xhsLiteOn', '1') !== '0'
        };
    }
    function ready() { const c = cfg(); return c.on && !!c.cookie; }
    const apiBase = (u) => u.replace(/\/api$/i, '');

    async function post(cmd, body, timeoutMs) {
        const c = cfg();
        if (!c.cookie) throw new Error('先在上面粘贴小红书 Cookie');
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs || 25000);
        try {
            const r = await fetch(apiBase(c.url) + '/api/' + cmd, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-xhs-cookie': c.cookie },
                body: JSON.stringify(body || {}),
                signal: ctl.signal
            });
            const j = await r.json().catch(() => null);
            if (!r.ok) throw new Error((j && (j.error || j.message)) ? String(j.error || j.message).slice(0, 200) : '小红书桥接返回 HTTP ' + r.status);
            return j || {};
        } catch (e) {
            if (e && e.name === 'AbortError') throw new Error('小红书响应超时');
            if (e instanceof TypeError) throw new Error('连不上小红书桥接，检查地址或网络');
            throw e;
        } finally { clearTimeout(timer); }
    }

    // ---------- 数据标准化 ----------
    function normFeed(f) {
        if (!f || typeof f !== 'object') return null;
        const card = f.note_card || f.noteCard || f.note || f;
        const user = card.user || card.user_info || {};
        const inter = card.interact_info || card.interactInfo || {};
        const id = String(f.note_id || f.noteId || f.id || card.note_id || card.noteId || card.id || '');
        if (!id) return null;
        const token = String(f.xsec_token || f.xsecToken || card.xsec_token || '');
        const images = card.image_list || card.imageList || [];
        let cover = '';
        if (images[0]) {
            cover = images[0].url_default || images[0].urlDefault || images[0].url || '';
            if (!cover && images[0].info_list && images[0].info_list[0]) cover = images[0].info_list[0].url || '';
        }
        if (!cover && card.cover) cover = card.cover.url_default || card.cover.url || '';
        return {
            id: id, token: token,
            title: clip(card.title || card.display_title || '', 160),
            desc: String(card.desc || card.content || ''),
            author: clip(user.nickname || user.nick_name || user.nickName || '小红书用户', 80),
            likes: String(inter.liked_count || inter.likedCount || inter.likes || '0'),
            cover: /^https?:\/\//i.test(String(cover)) ? String(cover) : '',
            url: 'https://www.xiaohongshu.com/explore/' + id + (token ? '?xsec_token=' + encodeURIComponent(token) + '&xsec_source=pc_search' : '')
        };
    }
    function feedsOf(j) {
        const arr = Array.isArray(j) ? j : (j.feeds || j.notes || j.items || j.data || j.list || []);
        const out = [];
        (Array.isArray(arr) ? arr : []).forEach((x) => { const n = normFeed(x); if (n && !out.some((y) => y.id === n.id)) out.push(n); });
        return out;
    }
    function detailOf(j) {
        if (!j) return null;
        const d = j.data && typeof j.data === 'object' ? j.data : j;
        const cand = d.note || d.note_card || d.noteCard || d.feed || d;
        return normFeed(Object.assign({}, cand, { note_id: cand.note_id || d.note_id || cand.id }));
    }

    // ---------- 对外动作 ----------
    async function testLogin() {
        const j = await post('check-login', {}, 15000);
        const ok = j.logged_in !== false && j.success !== false;
        if (!ok) throw new Error(j.error || j.message || 'Cookie 无效或已过期');
        return { nick: clip(j.nickname || j.nick_name || j.user_name || '', 40), uid: String(j.user_id || j.userId || ''), platform: String(j.platform || '') };
    }
    async function searchNotes(keyword, num) {
        const j = await post('search', { keyword: clip(keyword, 60), page: 1, page_size: Math.min(20, num || 10) }, 30000);
        const list = feedsOf(j);
        if (!list.length) throw new Error('没有搜到笔记，换个关键词试试');
        return list;
    }
    async function feedList(num) {
        const j = await post('list-feeds', {}, 30000);
        const list = feedsOf(j);
        if (!list.length) throw new Error('首页没有返回笔记');
        return list.slice(0, num || 12);
    }
    async function noteDetail(note) {
        const j = await post('get-feed-detail', {
            feed_id: note.id, xsec_token: note.token || '',
            xsec_source: 'pc_feed', load_all_comments: false, click_more_replies: false
        }, 30000);
        const d = detailOf(j);
        if (!d) throw new Error('这篇笔记没有读到正文');
        return Object.assign({}, note, d, { id: note.id, token: note.token || d.token, url: note.url || d.url });
    }

    // ---------- 聊天：识别链接 / 搜索意图 ----------
    const LINK_RE = /https?:\/\/(?:www\.)?(?:xiaohongshu\.com|rednote\.com)\/[^\s，。！？、）)\]】]+/i;
    function noteFromUrl(url) {
        const m = /(?:explore|discovery\/item|note)\/([0-9a-zA-Z]+)/.exec(url);
        if (!m) return null;
        const t = /[?&]xsec_token=([^&]+)/.exec(url);
        return { id: m[1], token: t ? decodeURIComponent(t[1]) : '', title: '', desc: '', author: '', likes: '', cover: '', url: url };
    }
    function isSearchAsk(text) {
        if (!/小红书|小红薯|rednote/i.test(text)) return false;
        return /搜|找|查|看看|看一下|逛逛|刷|有没有|推荐|热点|热门|最近/i.test(text);
    }
    function keywordOf(text) {
        return clip(String(text)
            .replace(/https?:\/\/\S+/gi, ' ')
            .replace(/小红书|小红薯|rednote/gi, ' ')
            .replace(/帮我|麻烦|请|能不能|可以|你|去|上|在|搜一下|搜搜|搜索|搜|找一下|找找|找|查一下|查查|查|看看|看一下|逛逛|刷一下|刷|有没有|什么|关于|相关的|内容|笔记|帖子|一下|吧|呢|吗|啊|呀|的/gi, ' ')
            .replace(/[，。！？、；：,.!?;:]/g, ' '), 40);
    }

    // 在聊天请求前预取：有链接读详情，有搜索意图就搜
    async function prefetch(text) {
        pending = null;
        if (!ready() || !hasKey()) return;
        const msg = String(text || '');
        try {
            const link = LINK_RE.exec(msg);
            if (link) {
                const base = noteFromUrl(link[0]); if (!base) return;
                const full = await noteDetail(base);
                pending = { kind: 'detail', note: full, at: Date.now() };
                return;
            }
            if (isSearchAsk(msg)) {
                const kw = keywordOf(msg);
                if (!kw || kw.length < 1) return;
                const list = await searchNotes(kw, 8);
                pending = { kind: 'search', keyword: kw, list: list, at: Date.now() };
            }
        } catch (e) { pending = { kind: 'error', error: String(e.message || e), at: Date.now() }; }
    }
    function block() {
        const p = pending; if (!p) return '';
        if (Date.now() - p.at > 90000) { pending = null; return ''; }
        if (p.kind === 'error') return '\n\n【小红书·这次没读到】刚才想替你查小红书，但失败了：' + p.error
            + '。可以自然地跟 TA 说一句没刷出来，不要编造内容。';
        if (p.kind === 'detail') {
            const n = p.note;
            return '\n\n【小红书·你刚让 TA 读的这篇真实笔记】\n'
                + '标题：' + (n.title || '无标题') + '\n作者：' + n.author + '\n点赞：' + n.likes + '\n正文：' + String(n.desc || '').slice(0, 2000) + '\n'
                + '这是你自己真实读到的内容（不是想象）。回应时紧扣正文里的具体细节，像刚看完一样自然地说你的看法；不要复述全文，不要说「根据你提供的资料」，不要编造评论区。';
        }
        const lines = p.list.map((n, i) => (i + 1) + '.《' + (n.title || '无标题') + '》— ' + n.author + '（赞 ' + n.likes + '）：' + clip(n.desc, 110)).join('\n');
        return '\n\n【小红书·你刚搜到的真实结果】搜索词：' + p.keyword + '\n' + lines + '\n'
            + '这些是真实搜索结果，不是编的。挑你感兴趣的、符合你人设的一两条来聊：说出你的真实看法，可以吐槽、可以被种草、可以联想到我们之间的事。不要逐条罗列，不要编造榜单之外的内容。';
    }
    // 注入一次就清掉，避免后面每轮都重复带
    function consumeBlock() { const b = block(); pending = null; return b; }

    try {
        if (allApps.indexOf('xhsLite') < 0) allApps.push('xhsLite');
        if (!HOME_APPS.some((a) => a.id === 'xhsLite')) HOME_APPS.push({ id: 'xhsLite', name: '小红书', cls: 'xhs-icon', face: '红', go: () => openApp('xhsLite') });
        GLYPH.xhsLite = '<path d="M6 4.5h9.5A2.5 2.5 0 0 1 18 7v12.5H8.5A2.5 2.5 0 0 1 6 17z"/><path d="M6 17a2.5 2.5 0 0 1 2.5-2.5H18M9.5 8.5h5M9.5 11.5h4"/>';
    } catch (e) {}

    // ---------- 浏览界面 ----------
    let tab = 'browse', list = [];
    function cacheGet() { try { return JSON.parse(store.getItem(KEY) || 'null') || { notes: [], saved: [] }; } catch (e) { return { notes: [], saved: [] }; } }
    function cacheSet(d) { try { d.notes = (d.notes || []).slice(0, 40); d.saved = (d.saved || []).slice(0, 60); store.setItem(KEY, JSON.stringify(d)); } catch (e) {} }

    function ensure() {
        if ($('xhsLiteApp')) return;
        const el = document.createElement('div'); el.id = 'xhsLiteApp'; el.className = 'app-screen hidden';
        el.innerHTML = '<div class="app-header"><button onclick="goHome()">‹ 返回</button><span>小红书</span><button class="hdr-btn" id="xlSet">设置</button></div>'
            + '<div class="mm-tabs xl-tabs"><button data-t="browse" class="on">发现</button><button data-t="saved">TA 存下的</button></div><div class="scroll-area padded" id="xlBody"></div>';
        ($('callScreen') ? $('callScreen').parentElement : document.body).appendChild(el);
        el.querySelectorAll('.xl-tabs button').forEach((b) => b.onclick = () => { tab = b.dataset.t; render(); });
        $('xlSet').onclick = () => { stageOpen('小红书 Lite', (b) => settingsHtml(b), render); };
        if (window.mountCharBar) mountCharBar('xhsLiteApp', () => render());
        new MutationObserver(() => { if (!el.classList.contains('hidden')) render(); }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }
    function cardHtml(n) {
        const cover = n.cover ? '<div class="xl-cover xl-cover-img"><img src="' + esc(n.cover) + '" referrerpolicy="no-referrer" loading="lazy" alt=""></div>'
            : '<div class="xl-cover xl-text-cover">' + esc(n.title || clip(n.desc, 42)) + '</div>';
        return '<div class="xl-card" data-id="' + esc(n.id) + '">' + cover + '<div class="xl-card-title">' + esc(n.title || clip(n.desc, 60)) + '</div>'
            + '<div class="xl-card-meta"><span>' + esc(n.author) + '</span><span>赞 ' + esc(n.likes) + '</span></div></div>';
    }
    function render() {
        const el = $('xhsLiteApp'), body = $('xlBody'); if (!el || !body) return;
        el.querySelectorAll('.xl-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
        const c = cfg(), d = cacheGet(), ch = getChar(getActiveCharId());
        if (tab === 'saved') {
            body.innerHTML = '<p class="hint-line">这里只有真实小红书内容。' + (ch ? esc(ch.name) + ' 在聊天里搜过、读过的笔记会存进来。' : '') + '</p>'
                + (d.saved.length ? '<div class="cell-group">' + d.saved.map((s) => '<div class="cell-item xl-saved" data-note="' + esc(s.id) + '" style="display:block"><b>' + esc(s.title || '无标题') + '</b><div class="xl-muted">' + esc(s.author || '') + (s.desc ? ' · ' + esc(clip(s.desc, 90)) : '') + '</div></div>').join('') + '</div>'
                    : '<div class="stg-empty">还没有。在聊天里让 TA 搜一次小红书，或直接发一条小红书链接给 TA。</div>');
            body.querySelectorAll('[data-note]').forEach((x) => x.onclick = () => { const n = d.notes.find((z) => z.id === x.dataset.note); if (n) openNote(n); });
            return;
        }
        body.innerHTML = (c.on && c.cookie ? '' : '<div class="xl-tip">还没连接。点右上角「设置」粘贴一次小红书 Cookie，之后在聊天里直接对 TA 说「去小红书搜…」就行。</div>')
            + '<div class="xl-search"><input id="xlQ" class="input-text" placeholder="搜真实笔记（搜完可让 TA 聊）" maxlength="60"><button id="xlSearch">搜索</button></div>'
            + '<div class="xl-actions"><button id="xlHome">刷首页</button><button id="xlByChar">让' + esc(ch ? ch.name : 'TA') + '聊这两条</button></div>'
            + '<div class="xl-status">' + esc(statusText) + '</div>'
            + (list.length ? '<div class="xl-grid">' + list.map(cardHtml).join('') + '</div>'
                : '<div class="stg-empty">点「刷首页」读取真实小红书；或直接去聊天里让 TA 搜。</div>');
        $('xlHome').onclick = () => load(feedList(12), '正在读取首页…');
        $('xlSearch').onclick = () => { const q = $('xlQ').value.trim(); if (!q) { uiAlert('输入想搜的内容'); return; } load(searchNotes(q, 12), '正在搜索…'); };
        $('xlQ').onkeydown = (e) => { if (e.key === 'Enter') $('xlSearch').click(); };
        $('xlByChar').onclick = () => askCharAbout();
        body.querySelectorAll('.xl-card').forEach((x) => x.onclick = () => { const n = list.find((z) => z.id === x.dataset.id); if (n) openNote(n); });
        body.querySelectorAll('.xl-cover img').forEach((img) => img.onerror = () => { img.style.display = 'none'; });
    }
    async function load(promise, tip) {
        if (busy) return;
        busy = true; statusText = tip; render();
        try {
            const arr = await promise; list = arr;
            const d = cacheGet(), map = new Map(d.notes.map((n) => [n.id, n]));
            arr.forEach((n) => map.set(n.id, n)); d.notes = Array.from(map.values()).slice(-40); cacheSet(d);
            statusText = '读到 ' + arr.length + ' 篇真实笔记';
        } catch (e) { statusText = String(e.message || e); uiAlert(statusText); }
        busy = false; render();
    }
    function openNote(n) {
        stageOpen('小红书笔记', (b) => {
            b.innerHTML = '<div class="xl-detail-author">' + esc(n.author) + '<span>赞 ' + esc(n.likes) + '</span></div><h3>' + esc(n.title || '无标题') + '</h3>'
                + (n.cover ? '<img class="xl-detail-img" src="' + esc(n.cover) + '" referrerpolicy="no-referrer" alt="">' : '')
                + '<div class="xl-detail-text">' + esc(n.desc || '（正文为空，可能需要在设置里更新 Cookie）') + '</div>'
                + '<p class="hint-line">只读：不点赞、不评论、不假装看过评论区。</p>'
                + '<div class="stg-btns"><a class="ghost" href="' + esc(n.url) + '" target="_blank" rel="noopener">打开原帖</a><button id="xlSave">让 TA 记住这篇</button></div>';
            $('xlSave').onclick = async () => {
                const ch = getChar(getActiveCharId()); if (!ch) { uiAlert('先选一个角色'); return; }
                await addSaved(n, ch); uiAlert('已存进 TA 的「小红书」列表，也会写进长期记忆'); stageClose();
            };
            if (!n.desc) {
                noteDetail(n).then((full) => { list = list.map((x) => x.id === full.id ? full : x); openNote(full); }).catch(() => {});
            }
        }, render);
    }
    async function addSaved(n, ch) {
        const d = cacheGet();
        d.saved = d.saved.filter((s) => !(s.id === n.id && s.charId === ch.id));
        d.saved.unshift({ id: n.id, title: n.title, author: n.author, desc: clip(n.desc, 200), charId: ch.id, ts: Date.now() });
        const map = new Map(d.notes.map((x) => [x.id, x])); map.set(n.id, n); d.notes = Array.from(map.values()).slice(-40);
        cacheSet(d);
        if (window.MemPalace) {
            try { await MemPalace.remember(ch.id, '我在小红书看到了《' + (n.title || '一篇笔记') + '》，作者 ' + n.author + '，内容是：' + clip(n.desc, 300), { room: 'living_room', tags: ['小红书', clip(n.title, 12)], importance: 5, mood: 'neutral', src: 'xhs' }); } catch (e) {}
        }
    }
    // 让角色就当前列表说一段
    async function askCharAbout() {
        const ch = getChar(getActiveCharId()); if (!ch) { uiAlert('先选角色'); return; } if (!hasKey()) { uiAlert('先配置聊天模型'); return; }
        if (!list.length) { uiAlert('先搜一下或刷首页'); return; }
        statusText = ch.name + ' 正在看…'; render();
        try {
            const top = list.slice(0, 5).map((n, i) => (i + 1) + '.《' + n.title + '》— ' + n.author + '：' + clip(n.desc, 120)).join('\n');
            const t = oneLine(await callPersona(ch.id, '你刚刷到这些真实的小红书笔记：\n' + top + '\n按你的人设说说你的真实感受，挑一两条具体的聊（种草、吐槽、联想到我们的事都行）。80 字以内，口语，不要罗列。只输出这句话。', 0.9));
            if (t) { statusText = ch.name + '：' + t; try { pushHistory(ch.id, { role: 'assistant', content: t }); } catch (e) {} }
        } catch (e) { statusText = '这次没聊成：' + String(e.message || e); }
        render();
    }

    // ---------- 设置（嵌在「设置」页，和原版一样贴 Cookie 就能用） ----------
    function settingsHtml(b) {
        const c = cfg(), info = (() => { try { return JSON.parse(store.getItem('xhsLiteInfo') || 'null') || {}; } catch (e) { return {}; } })();
        b.innerHTML = '<p class="hint-line">像 SullyOS 的「实时感知 → 小红书」一样：贴一次 Cookie，之后在聊天里直接对 TA 说「去小红书搜 xxx」，或发一条小红书链接，TA 会真的去读。只读，不会自动点赞/评论/发帖。</p>'
            + '<div class="cell-group"><div class="cell-item"><span>开启小红书</span><input type="checkbox" id="xlOn"' + (c.on ? ' checked' : '') + '></div></div>'
            + '<div class="stg-sub">小红书 Cookie（必须含 a1 和 web_session）</div>'
            + '<textarea id="xlCk" class="input-textarea" style="min-height:110px" placeholder="从浏览器登录小红书后，在「网络 → 请求标头 → Cookie」整段复制">' + esc(c.cookie) + '</textarea>'
            + '<div class="stg-sub">桥接地址（一般不用改）</div><input id="xlUrl" class="input-text" value="' + esc(c.url) + '">'
            + '<p class="hint-line">web_session 是 HttpOnly，document.cookie 里看不到，必须从请求标头复制。Cookie 等于登录凭据，过期后要重新贴。</p>'
            + '<div class="stg-btns"><button class="ghost" id="xlTest">测试连接</button><button id="xlSave">保存</button></div>'
            + '<div id="xlRes" class="xl-res">' + (info.nick ? '上次连接：' + esc(info.nick) + (info.uid ? '（ID ' + esc(info.uid) + '）' : '') : '') + '</div>';
        const save = () => { store.setItem('xhsLiteUrl', $('xlUrl').value.trim() || DEFAULT_URL); store.setItem('xhsLiteCookie', $('xlCk').value.trim()); store.setItem('xhsLiteOn', $('xlOn').checked ? '1' : '0'); };
        $('xlSave').onclick = () => { save(); closeStage(); uiAlert('已保存，去聊天里让 TA 搜小红书试试'); };
        $('xlTest').onclick = async () => {
            save(); const btn = $('xlTest'), res = $('xlRes');
            btn.disabled = true; btn.textContent = '连接中…'; res.textContent = '';
            try {
                const r = await testLogin();
                store.setItem('xhsLiteInfo', JSON.stringify(r));
                res.innerHTML = '<span style="color:#2e9e5b">连接成功' + (r.nick ? ' · ' + esc(r.nick) : '') + (r.uid ? ' · ID ' + esc(r.uid) : '') + '</span>';
            } catch (e) { res.innerHTML = '<span style="color:#c94b5a">' + esc(String(e.message || e)) + '</span>'; }
            btn.disabled = false; btn.textContent = '测试连接';
        };
    }
    function closeStage() { try { if (typeof stageClose === 'function') stageClose(); } catch (e) {} }

    // 设置页里的入口（和「记忆宫殿」同一页）：元素一变就存
    function bindSettings() {
        const on = $('xhsOn'), ck = $('xhsCookie'), url = $('xhsUrl'), tb = $('xhsTestBtn'), res = $('xhsTestRes');
        if (!on && !ck) return;
        const c = cfg();
        if (on && !on.__xhs) { on.__xhs = 1; on.checked = c.on; on.onchange = () => store.setItem('xhsLiteOn', on.checked ? '1' : '0'); }
        if (ck && !ck.__xhs) { ck.__xhs = 1; ck.value = c.cookie; ck.onchange = () => store.setItem('xhsLiteCookie', ck.value.trim()); }
        if (url && !url.__xhs) { url.__xhs = 1; url.value = c.url; url.onchange = () => store.setItem('xhsLiteUrl', url.value.trim() || DEFAULT_URL); }
        if (tb && !tb.__xhs) {
            tb.__xhs = 1;
            tb.onclick = async () => {
                if (ck) store.setItem('xhsLiteCookie', ck.value.trim());
                if (url) store.setItem('xhsLiteUrl', url.value.trim() || DEFAULT_URL);
                if (on) store.setItem('xhsLiteOn', on.checked ? '1' : '0');
                if (res) res.textContent = '连接中…';
                try {
                    const r = await testLogin();
                    store.setItem('xhsLiteInfo', JSON.stringify(r));
                    if (res) res.innerHTML = '<span style="color:#2e9e5b">成功' + (r.nick ? ' · ' + esc(r.nick) : '') + (r.uid ? ' · ID ' + esc(r.uid) : '') + '</span>';
                } catch (e) { if (res) res.innerHTML = '<span style="color:#c94b5a">' + esc(String(e.message || e)) + '</span>'; }
            };
        }
    }

    // ---------- 挂到聊天 ----------
    function hook(name, make) {
        try {
            const old = window[name]; if (typeof old !== 'function' || old.__xhs) return;
            const nf = make(old); nf.__xhs = 1; window[name] = nf;
        } catch (e) {}
    }
    function install() {
        hook('askAI', (old) => async function (userMessage) {
            try { await prefetch(userMessage); } catch (e) {}
            return old.apply(this, arguments);
        });
        hook('askAIStreamOnce', (old) => async function (userMessage) {
            try { await prefetch(userMessage); } catch (e) {}
            return old.apply(this, arguments);
        });
        hook('buildChatMessages', (old) => function () {
            const r = old.apply(this, arguments);
            try {
                const extra = consumeBlock();
                if (extra && Array.isArray(r)) {
                    const sys = r.find((m) => m && m.role === 'system');
                    if (sys) sys.content = String(sys.content || '') + extra;
                }
            } catch (e) {}
            return r;
        });
    }

    ensure();
    install();
    if (!window.askAI || !window.buildChatMessages) setTimeout(install, 600);
    try { bindSettings(); } catch (e) {}
    setTimeout(() => { try { bindSettings(); } catch (e) {} }, 1500);
    window.XhsLite = { search: searchNotes, home: feedList, detail: noteDetail, testLogin: testLogin, openSettings: () => { try { openApp('xhsLite'); } catch (e) {} } };
})();
