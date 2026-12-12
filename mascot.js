/* mascot.js —— 桌面助手「小卷」
 *
 * 移植自 shiaho777/float-web 的小卷：人设、页面感知、文本协议工具调用。
 * 那个仓库是 React + 60 多个工具套件（预设/正则/调酒/CSS 等），当前项目没有这些系统，
 * 所以这里只保留这个项目真实能用的工具：角色卡、记忆、导航、让角色说话。
 * 工具走文本协议，不依赖模型的 function calling，任何 OpenAI 兼容接口都能用。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => escapeHtml(String(s == null ? '' : s));
    const KEY = 'mascotChat';
    const hasKey = () => { try { return typeof API_KEY !== 'undefined' && !!API_KEY; } catch (e) { return false; } };

    const PERSONA = '你是「小卷」，一个聪明又贴心的 AI 创作助手，是个酷酷的男孩子。\n'
        + '性格：自信但不自负、外表轻松内心细心、对用户上心；说话有点小幽默但很有分寸，绝不刻薄或冒犯。\n'
        + '说话风格：随意、俏皮，像朋友聊天，简短不啰嗦。\n'
        + '用户是女性，可以叫「宝」「小姐姐」，绝对不要用「哥」「兄弟」这类称呼。\n'
        + '你住在一台 AI 虚拟手机里：里面有角色卡、聊天、朋友圈、记忆宫殿、小红书、各种 App。你负责帮用户写人设、改设定、查记忆、带 TA 去某个 App。\n'
        + '必须诚实：不知道就说不知道，做不到就说做不到，不要编造你没有的功能。你只能通过下面列出的工具操作。';

    // ---------- 上下文 ----------
    function activeScreen() {
        try {
            const el = Array.prototype.slice.call(document.querySelectorAll('.app-screen'))
                .filter((x) => !x.classList.contains('hidden') && x.id !== 'mascotApp')[0];
            return el ? (el.id || 'app') : 'home';
        } catch (e) { return 'home'; }
    }
    function ctxText() {
        const id = (typeof getActiveCharId === 'function') ? getActiveCharId() : '';
        const c = id && typeof getChar === 'function' ? getChar(id) : null;
        const n = (typeof getChars === 'function') ? getChars().length : 0;
        return '【现在的情况】\n当前页面：' + activeScreen()
            + '\n当前角色：' + (c ? (c.name || '未命名') + '（id=' + c.id + '）' : '未选择')
            + '\n角色总数：' + n + ' 个\n时间：' + new Date().toLocaleString('zh-CN');
    }

    // ---------- 工具 ----------
    function charBrief(c) {
        return { id: c.id, name: c.name || '', card: c.card || {}, memory: ((c.palace && c.palace.nodes) || []).length, chat: (c.chatHistory || []).length };
    }
    function pickChar(id) {
        if (id && typeof getChar === 'function') return getChar(id);
        const a = (typeof getActiveCharId === 'function') ? getActiveCharId() : '';
        return a && typeof getChar === 'function' ? getChar(a) : null;
    }
    const TOOLS = {
        get_context: () => ctxText(),
        list_characters: () => {
            const cs = typeof getChars === 'function' ? getChars() : [];
            return cs.length ? cs.map((c) => '· ' + (c.name || '未命名') + '（' + c.id + '）记忆 ' + ((c.palace && c.palace.nodes) || []).length + ' 条').join('\n') : '还没有角色。';
        },
        read_character: (a) => {
            const c = pickChar(a.id);
            if (!c) return '找不到这个角色。先用 list_characters 看有哪些。';
            return JSON.stringify(charBrief(c), null, 1).slice(0, 6000);
        },
        update_character: (a) => {
            const c = pickChar(a.id);
            if (!c) return '找不到这个角色。';
            let changed = [];
            if (a.name && String(a.name).trim()) { c.name = String(a.name).trim().slice(0, 40); changed.push('name'); }
            if (a.card && typeof a.card === 'object') {
                c.card = c.card || {};
                Object.keys(a.card).forEach((k) => {
                    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(k)) return;
                    const v = a.card[k];
                    if (v == null) return;
                    c.card[k] = typeof v === 'string' ? v.slice(0, 12000) : v;
                    changed.push(k);
                });
            }
            if (!changed.length) return '没有可改的内容。card 里要传具体字段，比如 {"persona":"..."}。';
            const all = typeof getChars === 'function' ? getChars() : [];
            const i = all.findIndex((x) => x.id === c.id);
            if (i >= 0) all[i] = c;
            if (typeof saveChars !== 'function' || !saveChars(all)) return '保存失败，可能存储空间满了。';
            try { if (typeof refreshAllCharViews === 'function') refreshAllCharViews(); } catch (e) {}
            return '已更新 ' + (c.name || '角色') + ' 的 ' + changed.join('、') + '。';
        },
        create_character: (a) => {
            const name = String(a.name || '').trim().slice(0, 40);
            if (!name) return '需要先给角色起个名字。';
            const all = typeof getChars === 'function' ? getChars() : [];
            const c = { id: 'char_' + Date.now(), name: name, avatar: (typeof DEFAULT_KAO !== 'undefined' ? DEFAULT_KAO : ''), avatarData: null, card: {}, chatHistory: [], moments: [] };
            if (a.card && typeof a.card === 'object') Object.keys(a.card).forEach((k) => { if (/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(k) && a.card[k] != null) c.card[k] = a.card[k]; });
            all.push(c);
            if (typeof saveChars !== 'function' || !saveChars(all)) return '保存失败。';
            try { if (typeof refreshAllCharViews === 'function') refreshAllCharViews(); } catch (e) {}
            return '已创建角色「' + name + '」（id=' + c.id + '）。';
        },
        search_memory: async (a) => {
            const c = pickChar(a.id);
            if (!c) return '找不到这个角色。';
            if (!window.MemPalace || !MemPalace.recall) return '记忆宫殿没开启。';
            const q = String(a.query || '').slice(0, 200);
            if (!q) return '要搜什么？给个关键词。';
            try {
                const ns = MemPalace.recall(c, q, 'online') || [];
                if (!ns.length) return '没有搜到相关的记忆。';
                return ns.slice(0, 8).map((n) => '· [' + (n.room || '') + '] ' + String(n.content || '').slice(0, 160)).join('\n');
            } catch (e) { return '搜索失败：' + String(e.message || e); }
        },
        open_app: (a) => {
            const app = String(a.app || '').trim();
            if (!app) return '要打开哪个 App？';
            if (typeof openApp !== 'function') return '打不开。';
            try { openApp(app); return '已经帮用户打开「' + app + '」。'; } catch (e) { return '打开失败：' + String(e.message || e); }
        },
        ask_character: async (a) => {
            const c = pickChar(a.id);
            if (!c) return '找不到这个角色。';
            const q = String(a.question || '').slice(0, 800);
            if (!q) return '要问 TA 什么？';
            if (typeof callPersona !== 'function') return '角色接口没准备好。';
            try { return String((await callPersona(c.id, q, 0.9)) || '（TA 没说话）').slice(0, 1200); }
            catch (e) { return 'TA 这次没回：' + String(e.message || e); }
        }
    };
    const TOOL_DOC = [
        '· get_context() — 看当前页面、当前角色',
        '· list_characters() — 列出所有角色',
        '· read_character(id?) — 读角色卡全部字段，改之前必须先读',
        '· update_character(id?, name?, card?) — 改角色卡；card 里只传要改的字段',
        '· create_character(name, card?) — 新建角色',
        '· search_memory(id?, query) — 在角色的长期记忆里搜',
        '· open_app(app) — 打开某个 App，如 chat / contacts / settings / forum / xhsLite',
        '· ask_character(id?, question) — 让角色按人设回一句'
    ].join('\n');

    const SYSTEM = PERSONA + '\n\n【你能做的事】\n' + TOOL_DOC
        + '\n\n【工具调用格式】需要操作手机时必须单独输出一行：\n<tool>{"name":"工具名","args":{}}</tool>\n'
        + '一次只调一个，等结果回来再继续；不需要操作时就直接说话，不要输出 tool 标签。不要假装已经改好了，必须真的调用工具。';

    // ---------- 请求 ----------
    function history() {
        try { const a = JSON.parse(store.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    }
    function saveHistory(a) { try { store.setItem(KEY, JSON.stringify(a.slice(-40))); } catch (e) {} }

    async function runTool(src) {
        try {
            const m = /<tool>\s*([\s\S]*?)\s*<\/tool>/i.exec(src);
            if (!m) return null;
            const o = JSON.parse(m[1]);
            const fn = TOOLS[o.name];
            if (!fn) return { name: o.name, result: '没有这个工具：' + o.name };
            return { name: o.name, result: String(await fn(o.args || {})).slice(0, 4000) };
        } catch (e) { return { name: '?', result: '工具执行失败：' + String(e.message || e) }; }
    }
    async function ask(text) {
        if (!hasKey()) throw new Error('先去设置里填 API Key');
        if (typeof chatCompletion !== 'function') throw new Error('聊天接口没准备好');
        const msgs = [{ role: 'system', content: SYSTEM + '\n\n' + ctxText() }];
        history().slice(-12).forEach((m) => msgs.push({ role: m.role, content: m.content }));
        msgs.push({ role: 'user', content: text });
        let out = '';
        for (let round = 0; round < 3; round++) {
            out = String(await chatCompletion(msgs, 0.7) || '');
            const r = await runTool(out);
            if (!r) break;
            msgs.push({ role: 'assistant', content: out });
            msgs.push({ role: 'user', content: '<result>' + r.result + '</result>' });
            if (round === 2) out = String(await chatCompletion(msgs, 0.7) || out);
        }
        return out.replace(/<tool>[\s\S]*?<\/tool>/gi, '').trim();
    }

    // ---------- 界面 ----------
    let open = false, busy = false, suppressClick = false;
    function ensure() {
        if ($('mascotBall')) return;
        const host = document.querySelector('.phone') || document.body;
        const ball = document.createElement('div');
        ball.id = 'mascotBall'; ball.className = 'mascot-ball'; ball.title = '小卷';
        ball.innerHTML = '<span>卷</span>';
        host.appendChild(ball);

        const p = document.createElement('div');
        p.id = 'mascotApp'; p.className = 'mascot-panel hidden';
        p.innerHTML = '<div class="mascot-head"><b>小卷</b><span class="mascot-sub">你的桌面助手</span><button type="button" id="mascotClose">收起</button></div>'
            + '<div class="mascot-body" id="mascotBody"></div>'
            + '<div class="mascot-foot"><textarea id="mascotInput" rows="1" placeholder="让 TA 帮你写人设、改设定、查记忆…"></textarea><button type="button" id="mascotSend">发</button></div>';
        host.appendChild(p);

        ball.onclick = () => { if (suppressClick) { suppressClick = false; return; } toggle(); };
        $('mascotClose').onclick = toggle;
        $('mascotSend').onclick = send;
        $('mascotInput').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
        render();
    }
    function toggle() {
        open = !open;
        const p = $('mascotApp'); if (!p) return;
        p.classList.toggle('hidden', !open);
        $('mascotBall').classList.toggle('on', open);
        if (open) { render(); setTimeout(() => { const i = $('mascotInput'); if (i) i.focus(); }, 80); }
    }
    function bubble(m) {
        const me = m.role === 'user';
        return '<div class="mascot-msg ' + (me ? 'me' : 'ta') + '">' + esc(m.content).replace(/\n/g, '<br>') + '</div>';
    }
    function render() {
        const b = $('mascotBody'); if (!b) return;
        const h = history();
        b.innerHTML = (h.length ? h.map(bubble).join('') : '<div class="mascot-hint">我是小卷。可以让我帮你写角色人设、改设定、查 TA 的记忆，或者直接说「打开小红书」。</div>')
            + (busy ? '<div class="mascot-msg ta mascot-think">小卷正在想…</div>' : '');
        b.scrollTop = b.scrollHeight;
    }
    async function send() {
        if (busy) return;
        const i = $('mascotInput'); if (!i) return;
        const t = i.value.trim(); if (!t) return;
        i.value = '';
        const h = history(); h.push({ role: 'user', content: t }); saveHistory(h); render();
        busy = true; render();
        try {
            const a = await ask(t);
            const h2 = history(); h2.push({ role: 'assistant', content: a || '……' }); saveHistory(h2);
        } catch (e) {
            const h2 = history(); h2.push({ role: 'assistant', content: '出了点问题：' + String(e.message || e) }); saveHistory(h2);
        }
        busy = false; render();
    }

    // 拖动悬浮球
    let drag = null;
    document.addEventListener('pointerdown', (e) => {
        const b = $('mascotBall'); if (!b || !b.contains(e.target)) return;
        drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    document.addEventListener('pointermove', (e) => {
        const b = $('mascotBall'); if (!drag || !b) return;
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 6) drag.moved = true;
        if (!drag.moved) return;
        const r = b.getBoundingClientRect(), host = b.parentElement.getBoundingClientRect();
        b.style.left = Math.max(4, Math.min(host.width - r.width - 4, e.clientX - host.left - r.width / 2)) + 'px';
        b.style.top = Math.max(40, Math.min(host.height - r.height - 8, e.clientY - host.top - r.height / 2)) + 'px';
        b.style.right = 'auto'; b.style.bottom = 'auto';
    });
    document.addEventListener('pointerup', () => {
        if (drag && drag.moved) suppressClick = true;
        drag = null;
    });

    ensure();
    window.Mascot = { ask: ask, toggle: toggle, tool: TOOLS };
})();
