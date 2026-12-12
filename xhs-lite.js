/* xhs-lite.js —— 真实小红书只读浏览 + 角色自主活动 + 长期记忆
 * 桥接由 xhs_bridge.py 提供，上游为 MIT 项目 cv-cat/Spider_XHS。
 * 不内置公共代理，不生成假笔记；Cookie 只保存在本机并直接发给自己配置的桥接。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id), esc = (s) => escapeHtml(String(s == null ? '' : s));
    const KEY = 'xhsLiteData';
    const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
    let tab = 'browse', currentNotes = [], roaming = false, roamStatus = '';

    function D() {
        let d = null; try { d = JSON.parse(store.getItem(KEY) || 'null'); } catch (e) {}
        if (!d || typeof d !== 'object') d = {};
        d.notes = Array.isArray(d.notes) ? d.notes : [];
        d.activities = Array.isArray(d.activities) ? d.activities : [];
        d.saved = Array.isArray(d.saved) ? d.saved : [];
        return d;
    }
    function S(d) {
        d.notes = d.notes.slice(0, 60); d.activities = d.activities.slice(0, 100); d.saved = d.saved.slice(0, 80);
        store.setItem(KEY, JSON.stringify(d));
    }
    function cfg() {
        return { url: String(store.getItem('xhsBridgeUrl') || 'http://127.0.0.1:8787/api').trim().replace(/\/+$/, ''),
            token: String(store.getItem('xhsBridgeToken') || '').trim(), cookie: String(store.getItem('xhsCookie') || '').trim() };
    }
    function cleanNotes(a) {
        const seen = new Set(), out = [];
        (Array.isArray(a) ? a : []).forEach((n) => {
            if (!n || !n.id || seen.has(String(n.id))) return;
            seen.add(String(n.id));
            out.push({ id: clip(n.id, 64), title: clip(n.title, 160), desc: String(n.desc || '').slice(0, 12000),
                author: clip(n.author || '小红书用户', 100), likes: clip(n.likes || '0', 30),
                cover: /^https?:\/\//i.test(String(n.cover || '')) ? String(n.cover) : '',
                url: /^https:\/\/(?:[a-z0-9-]+\.)*xiaohongshu\.com\//i.test(String(n.url || '')) ? String(n.url) : '' });
        });
        return out;
    }
    function mergeNotes(notes) {
        const d = D(), map = new Map(d.notes.map((n) => [String(n.id), n]));
        notes.forEach((n) => map.set(String(n.id), Object.assign({}, map.get(String(n.id)) || {}, n)));
        d.notes = notes.concat(Array.from(map.values()).filter((n) => !notes.some((x) => String(x.id) === String(n.id))));
        S(d);
    }
    async function api(action, body) {
        const c = cfg();
        if (!c.cookie) throw new Error('先点右上角设置，填入完整登录 Cookie');
        if (!c.cookie.includes('a1=') || !c.cookie.includes('web_session=')) throw new Error('Cookie 必须包含 a1 和 web_session；web_session 不能通过 document.cookie 获取');
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 90000);
        try {
            const headers = { 'Content-Type': 'application/json', 'X-Xhs-Cookie': c.cookie };
            if (c.token) headers['X-Bridge-Token'] = c.token;
            const r = await fetch(c.url + '/' + action, { method: 'POST', headers: headers, body: JSON.stringify(body || {}), signal: ctl.signal });
            const j = await r.json().catch(() => null);
            if (!r.ok || !j || !j.ok) throw new Error(j && j.error ? String(j.error) : '桥接返回 HTTP ' + r.status);
            return cleanNotes(j.notes);
        } catch (e) {
            if (e && e.name === 'AbortError') throw new Error('桥接响应超时，请检查服务和网络');
            if (e instanceof TypeError) throw new Error('连不上桥接。请检查地址、CORS；若小手机是 HTTPS，桥接也必须用 HTTPS');
            throw e;
        } finally { clearTimeout(timer); }
    }

    try {
        if (allApps.indexOf('xhsLite') < 0) allApps.push('xhsLite');
        if (!HOME_APPS.some((a) => a.id === 'xhsLite')) HOME_APPS.push({ id: 'xhsLite', name: '小红书', cls: 'xhs-icon', face: '红', go: () => openApp('xhsLite') });
        GLYPH.xhsLite = '<path d="M6 4.5h9.5A2.5 2.5 0 0 1 18 7v12.5H8.5A2.5 2.5 0 0 1 6 17z"/><path d="M6 17a2.5 2.5 0 0 1 2.5-2.5H18M9.5 8.5h5M9.5 11.5h4"/>';
    } catch (e) {}

    function ensure() {
        if ($('xhsLiteApp')) return;
        const el = document.createElement('div'); el.id = 'xhsLiteApp'; el.className = 'app-screen hidden';
        el.innerHTML = '<div class="app-header"><button onclick="goHome()">‹ 返回</button><span>小红书 Lite</span><button class="hdr-btn" id="xlSet">设置</button></div>'
            + '<div class="mm-tabs xl-tabs"><button data-t="browse" class="on">真实浏览</button><button data-t="history">TA的记录</button></div><div class="scroll-area padded" id="xlBody"></div>';
        ($('callScreen') ? $('callScreen').parentElement : document.body).appendChild(el);
        el.querySelectorAll('.xl-tabs button').forEach((b) => b.onclick = () => { tab = b.dataset.t; render(); });
        $('xlSet').onclick = openSettings;
        if (window.mountCharBar) mountCharBar('xhsLiteApp', () => render());
        new MutationObserver(() => { if (!el.classList.contains('hidden')) render(); }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }
    function noteCard(n) {
        const cover = n.cover ? '<div class="xl-cover xl-cover-img"><img src="' + esc(n.cover) + '" referrerpolicy="no-referrer" loading="lazy" alt=""></div>'
            : '<div class="xl-cover xl-text-cover">' + esc(n.title || n.desc.slice(0, 42) || '小红书笔记') + '</div>';
        return '<div class="xl-card" data-id="' + esc(n.id) + '">' + cover + '<div class="xl-card-title">' + esc(n.title || n.desc.slice(0, 60)) + '</div>'
            + '<div class="xl-card-meta"><span>' + esc(n.author) + '</span><span>赞 ' + esc(n.likes || '0') + '</span></div></div>';
    }
    function render() {
        const el = $('xhsLiteApp'), body = $('xlBody'); if (!el || !body) return;
        el.querySelectorAll('.xl-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
        const c = getChar(getActiveCharId()), d = D();
        if (tab === 'history') {
            const acts = d.activities.filter((a) => !c || a.charId === c.id), saved = d.saved.filter((s) => !c || s.charId === c.id);
            body.innerHTML = '<p class="hint-line">这里记录的是角色通过真实桥接看过、搜过什么；不是本地虚拟广场的内容。</p>'
                + '<div class="stg-sub">保存的话题（' + saved.length + '）</div><div class="cell-group">'
                + (saved.length ? saved.map((s) => '<div class="cell-item xl-saved" data-note="' + esc(s.noteId) + '" style="display:block"><b>' + esc(s.title) + '</b><div class="xl-muted">' + esc(s.desc) + '</div></div>').join('') : '<div class="stg-empty">TA 还没有保存话题</div>') + '</div>'
                + '<div class="stg-sub">活动记录（' + acts.length + '）</div><div class="cell-group">'
                + (acts.length ? acts.map((a) => '<div class="cell-item" style="display:block;cursor:default"><div class="xl-muted">' + esc(agoText(a.ts)) + ' · ' + esc(a.action === 'search' ? '搜索「' + a.keyword + '」' : a.action === 'idle' ? '休息' : '刷首页') + '</div><div class="xl-thought">' + esc(a.thought) + '</div>' + (a.titles && a.titles.length ? '<div class="xl-muted">看到：' + esc(a.titles.join('、')) + '</div>' : '') + '</div>').join('') : '<div class="stg-empty">还没有活动。回到「真实浏览」，点「让TA自主刷」。</div>') + '</div>';
            body.querySelectorAll('[data-note]').forEach((x) => x.onclick = () => { const n = D().notes.find((z) => String(z.id) === x.dataset.note); if (n) openNote(n.id); else uiAlert('原笔记缓存已不存在，可以重新搜索标题'); });
            return;
        }
        currentNotes = d.notes;
        const ready = cfg().cookie;
        body.innerHTML = '<div class="xl-role">' + (c ? '<span class="xl-role-av">' + charAvatarInner(c) + '</span><div><b>' + esc(c.name) + ' 的小红书时间</b><p>TA 会按人设、近期聊天和历史活动决定刷首页、搜索或休息；看过的话题可以写进长期记忆。</p></div>' : '<div><b>还没有选择角色</b><p>先去通讯录创建角色。</p></div>') + '</div>'
            + '<p class="hint-line">TA 通过你配置的账号只读浏览，不代表 TA 拥有独立真实账号。不会自动点赞、评论或发帖。</p>'
            + (ready ? '' : '<button class="xl-connect" id="xlConnect">连接自建桥接后读取真实小红书</button>')
            + '<div class="xl-search"><input id="xlQ" class="input-text" placeholder="搜索真实笔记" maxlength="80"><button id="xlSearch">搜索</button></div>'
            + '<div class="xl-actions"><button id="xlHome">刷首页</button><button id="xlRoam"' + (roaming ? ' disabled' : '') + '>' + (roaming ? 'TA正在活动…' : '让TA自主刷') + '</button></div>'
            + '<div id="xlStatus" class="xl-status">' + esc(roamStatus) + '</div>'
            + (currentNotes.length ? '<div class="xl-grid">' + currentNotes.map(noteCard).join('') + '</div>' : '<div class="stg-empty">还没有真实笔记。配置桥接后刷首页或搜索；这里不会用本地假内容代替。</div>');
        if ($('xlConnect')) $('xlConnect').onclick = openSettings;
        $('xlHome').onclick = () => loadHome();
        $('xlSearch').onclick = () => loadSearch($('xlQ').value);
        $('xlQ').onkeydown = (e) => { if (e.key === 'Enter') loadSearch($('xlQ').value); };
        $('xlRoam').onclick = freeRoam;
        body.querySelectorAll('.xl-card').forEach((x) => x.onclick = () => openNote(x.dataset.id));
        body.querySelectorAll('.xl-cover img').forEach((img) => { img.onerror = () => { img.style.display = 'none'; }; });
    }
    async function loadHome() {
        roamStatus = '正在读取真实首页…'; render();
        try { const notes = await api('homefeed', { num: 12 }); mergeNotes(notes); currentNotes = notes; roamStatus = '已读取 ' + notes.length + ' 篇真实笔记'; }
        catch (e) { roamStatus = String(e.message || e); uiAlert(roamStatus); }
        render();
    }
    async function loadSearch(query) {
        query = clip(query, 80); if (!query) { uiAlert('先输入想搜索的内容'); return; }
        roamStatus = '正在搜索「' + query + '」…'; render();
        try { const notes = await api('search', { query: query, num: 12 }); mergeNotes(notes); const d = D(); d.notes = notes.concat(d.notes.filter((n) => !notes.some((x) => x.id === n.id))); S(d); roamStatus = '找到 ' + notes.length + ' 篇相关笔记'; }
        catch (e) { roamStatus = String(e.message || e); uiAlert(roamStatus); }
        render();
    }
    function openSettings() {
        stageOpen('小红书 Lite 连接', (b) => {
            const c = cfg();
            b.innerHTML = '<p class="hint-line">使用你自己部署的只读桥接。Cookie 仅存于本机，每次通过自定义请求头发给该桥接；不要填来路不明的公共地址。</p>'
                + '<div class="stg-sub">桥接地址（以 /api 结尾）</div><input id="xlu" class="input-text" value="' + esc(c.url) + '" placeholder="https://你的服务器.example/api">'
                + '<div class="stg-sub">桥接访问令牌（可选，公网建议设置）</div><input id="xlt" type="password" class="input-text" value="' + esc(c.token) + '" autocomplete="off">'
                + '<div class="stg-sub">完整登录 Cookie</div><textarea id="xlc" class="input-textarea" style="min-height:120px" placeholder="必须包含 a1=...; web_session=...">' + esc(c.cookie) + '</textarea>'
                + '<p class="hint-line">请在浏览器开发者工具的「网络 → 请求标头 → Cookie」中复制。web_session 是 HttpOnly，document.cookie 里看不到。Cookie 等于登录凭据，过期后需自行更新。</p>'
                + '<p class="hint-line">上游：<a href="https://github.com/cv-cat/Spider_XHS" target="_blank" rel="noopener">cv-cat/Spider_XHS</a>（MIT）。桥接文件为项目根目录的 xhs_bridge.py。</p>'
                + '<div class="stg-btns"><button class="ghost" id="xlTest">保存并测试</button><button id="xlSave">保存</button></div>';
            const save = () => { store.setItem('xhsBridgeUrl', $('xlu').value.trim()); store.setItem('xhsBridgeToken', $('xlt').value.trim()); store.setItem('xhsCookie', $('xlc').value.trim()); };
            $('xlSave').onclick = () => { save(); stageClose(); };
            $('xlTest').onclick = async () => { save(); const bt = $('xlTest'); bt.disabled = true; bt.textContent = '测试中…'; try { const a = await api('homefeed', { num: 1 }); mergeNotes(a); uiAlert('连接成功，读到真实笔记'); } catch (e) { uiAlert(String(e.message || e)); } bt.disabled = false; bt.textContent = '保存并测试'; };
        }, render);
    }
    function openNote(id) {
        const cached = D().notes.find((n) => String(n.id) === String(id)); if (!cached) return;
        stageOpen('真实笔记', (b) => {
            const draw = (n, loading) => {
                b.innerHTML = '<div class="xl-detail-author">' + esc(n.author) + '<span>赞 ' + esc(n.likes || '0') + '</span></div><h3>' + esc(n.title || '无标题') + '</h3>'
                    + (n.cover ? '<img class="xl-detail-img" src="' + esc(n.cover) + '" referrerpolicy="no-referrer" alt="">' : '')
                    + '<div class="xl-detail-text">' + esc(n.desc || (loading ? '正在读取正文…' : '这篇笔记没有返回正文')) + '</div>'
                    + '<p class="hint-line">只读模式未读取评论区，角色不会假装看过评论。</p><div class="stg-btns"><a class="ghost" href="' + esc(n.url) + '" target="_blank" rel="noopener">打开原帖</a><button id="xlThink">让TA看后记住</button></div>';
                $('xlThink').onclick = () => rememberNote(n);
            };
            draw(cached, true);
            api('detail', { url: cached.url }).then((notes) => {
                if (!notes.length) return; const n = Object.assign({}, cached, notes[0]); mergeNotes([n]); draw(n, false);
            }).catch((e) => { if (!cached.desc) { const p = b.querySelector('.xl-detail-text'); if (p) p.textContent = '详情读取失败：' + String(e.message || e); } });
        }, render);
    }
    function recentChat(c) {
        return (c.chatHistory || []).slice(-6).map((m) => (m.role === 'user' ? 'TA' : '我') + '：' + clip(m.content, 120)).join('\n');
    }
    function status(text) { roamStatus = text; const el = $('xlStatus'); if (el) el.textContent = text; }
    async function rememberNote(n) {
        const c = getChar(getActiveCharId()); if (!c) { uiAlert('先选择角色'); return; } if (needKey()) return;
        try {
            const thought = oneLine(await callPersona(c.id, '你刚才通过真实小红书读到一篇笔记。\n标题：' + n.title + '\n作者：' + n.author + '\n正文：' + String(n.desc || '').slice(0, 1800) + '\n请按你的人设说真实感想，并提炼想记住的要点。不要评论作者，不要假装看过评论区。只输出 80-180 字的第一人称想法。', 0.9));
            await saveActivity(c, 'browse', '', thought, [n.title], [{ noteId: n.id, title: n.title, desc: clip(thought, 160) }]);
            uiAlert('TA 的感想已写进记忆宫殿'); stageClose();
        } catch (e) { uiAlert('这次没有整理好：' + String(e.message || e)); }
    }
    async function saveActivity(c, action, keyword, thought, titles, topics) {
        const d = D(), now = Date.now(), savedTopics = (topics || []).slice(0, 3);
        d.activities.unshift({ id: 'xa' + now.toString(36), charId: c.id, action: action, keyword: keyword || '', thought: clip(thought || '看了看，没有特别想记住的。', 700), titles: (titles || []).slice(0, 6), ts: now });
        savedTopics.forEach((t) => {
            if (!t || !t.noteId) return;
            d.saved = d.saved.filter((s) => !(s.charId === c.id && String(s.noteId) === String(t.noteId)));
            d.saved.unshift({ charId: c.id, noteId: String(t.noteId), title: clip(t.title, 160), desc: clip(t.desc, 300), ts: now });
        });
        S(d);
        if (action === 'idle') return;
        const summary = '我在小红书' + (action === 'search' ? '搜索了「' + keyword + '」' : '刷了一会儿首页') + '。' + clip(thought, 260)
            + (savedTopics.length ? ' 我记住了：' + savedTopics.map((t) => clip(t.title, 40)).join('、') : '');
        try { logActivity(c.id, 'xhs', action === 'search' ? 'TA 在小红书搜索了「' + keyword + '」并留下感想' : 'TA 在小红书浏览了真实笔记并留下感想'); } catch (e) {}
        if (window.MemPalace) await MemPalace.remember(c.id, summary, { room: 'living_room', tags: ['小红书'].concat(savedTopics.map((t) => clip(t.title, 12))).slice(0, 5), importance: savedTopics.length ? 6 : 4, mood: 'neutral', src: 'xhs' });
    }
    async function freeRoam() {
        if (roaming) return;
        const c = getChar(getActiveCharId()); if (!c) { uiAlert('先选择角色'); return; } if (needKey()) return;
        roaming = true; render();
        try {
            status(c.name + ' 正在决定想做什么…');
            const past = D().activities.filter((a) => a.charId === c.id).slice(0, 5).map((a) => (a.action === 'search' ? '搜索了' + a.keyword : a.action === 'idle' ? '选择休息' : '刷了首页') + '：' + clip(a.thought, 80)).join('\n');
            const raw = await callPersona(c.id, '现在是你的自由活动时间，你可以通过这台小手机只读使用真实小红书。根据你的人设、心情、最近聊天和过去活动，决定刷首页、搜索或休息。\n【最近聊天】\n' + (recentChat(c) || '暂无') + '\n【过去的小红书活动】\n' + (past || '暂无') + '\n只输出 JSON：{"action":"browse|search|idle","thinking":"第一人称原因","keyword":"search 时的具体关键词"}。不要发帖、点赞或评论，不要每次都做同样的事。', 0.9);
            const decision = parseJSONLoose(raw) || {}; let action = ['browse', 'search', 'idle'].includes(decision.action) ? decision.action : 'browse';
            const keyword = clip(decision.keyword, 80); if (action === 'search' && !keyword) action = 'browse';
            if (action === 'idle') {
                await saveActivity(c, 'idle', '', decision.thinking || '这次想休息，不刷手机。', [], []); roamStatus = c.name + ' 这次选择休息'; return;
            }
            status(c.name + (action === 'search' ? ' 正在搜索「' + keyword + '」…' : ' 正在刷首页…'));
            const notes = await api(action === 'search' ? 'search' : 'homefeed', action === 'search' ? { query: keyword, num: 8 } : { num: 8 });
            mergeNotes(notes);
            if (!notes.length) throw new Error('没有读到笔记');
            status(c.name + ' 正在整理看到的内容…');
            const list = notes.slice(0, 8).map((n, i) => (i + 1) + '. [id=' + n.id + ']《' + n.title + '》作者 ' + n.author + '；' + clip(n.desc, 180)).join('\n');
            const reactionRaw = await callPersona(c.id, '你刚才' + (action === 'search' ? '搜索「' + keyword + '」' : '刷首页') + '，看到这些真实笔记：\n' + list + '\n请按人设表达真实反应。只看内容，不对陌生人评论，不编造没有出现的细节。只输出 JSON：{"thinking":"80-220字第一人称感想","savedTopics":[{"noteId":"上面真实存在的id","title":"笔记标题","desc":"想记住的要点"}],"wantToViewDetail":{"noteId":"可选，上面真实存在的id"}}。savedTopics 最多2个，没有就空数组。', 0.85);
            const reaction = parseJSONLoose(reactionRaw) || {}, ids = new Set(notes.map((n) => String(n.id)));
            const topics = (Array.isArray(reaction.savedTopics) ? reaction.savedTopics : []).filter((t) => t && ids.has(String(t.noteId))).slice(0, 2);
            let thought = clip(reaction.thinking || decision.thinking, 600), detailId = reaction.wantToViewDetail && String(reaction.wantToViewDetail.noteId);
            if (detailId && ids.has(detailId)) {
                const picked = notes.find((n) => String(n.id) === detailId);
                try {
                    status(c.name + ' 正在细读《' + picked.title + '》…');
                    const full = await api('detail', { url: picked.url }); if (full.length) { mergeNotes(full); Object.assign(picked, full[0]); }
                    const extra = await callPersona(c.id, '你进一步细读了真实笔记《' + picked.title + '》。正文：' + String(picked.desc || '').slice(0, 2200) + '\n补充一段第一人称感想（60-150字），只说正文，不假装看过评论。只输出正文。', 0.8);
                    thought += ' ' + oneLine(extra);
                } catch (e) { thought += ' 想细读的那篇暂时没有加载成功。'; }
            }
            status('正在把这次活动写进长期记忆…');
            await saveActivity(c, action, keyword, thought, notes.map((n) => n.title), topics);
            roamStatus = c.name + ' 已刷完，并记住了这次活动'; tab = 'history';
        } catch (e) { roamStatus = String(e.message || e); uiAlert(roamStatus); }
        finally { roaming = false; render(); }
    }

    ensure();
    window.XhsLite = { api: api, freeRoam: freeRoam, render: render };
})();
