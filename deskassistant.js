/* deskassistant.js —— 桌面 App「小助手」
 * 移植自 float-web（Pneuma）的桌面小助手逻辑，适配凛凛机：
 * 和角色对话，让 TA 直接帮你改：
 *  - 角色卡（sections 分项 / 基础信息）
 *  - 世界书（新建 / 加词条 / 改词条 / 绑定角色）
 *  - 角色预设（凛凛机式：常驻提示词，按角色单独保存，聊天时自动注入）
 * 所有修改先给预览，确认后才落库；每一步都走 UI 弹窗，不静默改动。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => escapeHtml(String(s == null ? '' : s));
    const g = (k, d) => { const v = store.getItem(k); return v == null ? d : v; };
    const s = (k, v) => { try { v == null ? store.removeItem(k) : store.setItem(k, v); } catch (e) { } };

    const ICON_BOT = '<path d="M7 8.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z"/><path d="M12 8.5V5.5M12 5.5a1.4 1.4 0 1 0-.01 0z"/><circle cx="9" cy="13.5" r=".9" fill="currentColor"/><circle cx="15" cy="13.5" r=".9" fill="currentColor"/><path d="M9.5 16.2h5"/>';

    try { if (allApps.indexOf('dskA') < 0) allApps.push('dskA'); GLYPH.dskA = ICON_BOT; } catch (e) { }

    // ───────── 状态 ─────────
    const S = { charId: null, msgs: [], pending: null, busy: false };

    const chatKey = () => 'dskA_chat_' + (S.charId || '_');
    function loadMsgs() { try { S.msgs = JSON.parse(g(chatKey(), '[]') || '[]') || []; } catch (e) { S.msgs = []; } }
    function saveMsgs() { s(chatKey(), JSON.stringify(S.msgs.slice(-80))); }
    function addMsg(r, t, extra) { const m = Object.assign({ r, t, ts: Date.now() }, extra || {}); S.msgs.push(m); saveMsgs(); return m; }

    // ───────── 角色 / 世界书 / 预设 读取 ─────────
    function chars() { try { return JSON.parse(store.getItem('characters') || '[]') || []; } catch (e) { return []; } }
    function saveCharsAll(cs) { store.setItem('characters', JSON.stringify(cs)); }
    function curChar() { return chars().find(c => c.id === S.charId) || null; }
    function worlds() { return getWorlds(); }
    function presetOf(id) { try { return JSON.parse(g('dskA_preset_' + id, 'null') || 'null'); } catch (e) { return null; } }
    function savePreset(id, p) { s('dskA_preset_' + id, p ? JSON.stringify(p) : null); }

    function charBrief(c) {
        if (!c) return '';
        const secs = (c.card && c.card.sections || []).slice(0, 12)
            .map(x => '- ' + (x.t || '条目') + '：' + String(x.v || '').slice(0, 60)).join('\n');
        return '角色名：' + (c.name || '') + '\n性别：' + (c.gender || '未设') + '\n世界书绑定：' + (worldIdsOfChar(c) || []).join('、') + '\n设定分项：\n' + (secs || '（空）');
    }
    function worldBrief() {
        return worlds().map(w => '- id=' + w.id + ' 名称：' + (w.name || '') + ' 词条数：' + ((w.data && w.data.entries || []).length)).join('\n') || '（还没有世界书）';
    }
    function presetBrief(id) {
        const p = presetOf(id);
        if (!p || !p.items || !p.items.length) return '（还没有预设）';
        return p.items.map((it, i) => '- [' + (it.on === false ? '关' : '开') + '] #' + i + ' ' + it.name + '：' + String(it.text || '').slice(0, 50)).join('\n');
    }

    // ───────── 系统提示词：告诉助手它能改什么 ─────────
    function sysPrompt() {
        const c = curChar();
        return '你是凛凛机手机里的「桌面小助手」，任务是根据用户的要求，直接生成对当前角色资料的修改。当前角色：\n'
            + (c ? charBrief(c) : '（还没选角色）')
            + '\n\n这个角色的预设（聊天时注入的常驻提示词）：\n' + presetBrief(S.charId)
            + '\n\n全部世界书：\n' + worldBrief()
            + '\n\n你可以输出一条修改指令，格式必须是单个 JSON 对象（不要 markdown 代码块、不要多余文字）：'
            + '\n{"action":"card","name":"角色名(可省略)","sections":[{"g":"分组可空","t":"标题","v":"内容"}]} —— 整份替换角色卡分项'
            + '\n{"action":"preset","items":[{"name":"条目名","text":"提示词内容","on":true}],"replace":false} —— replace=false 追加、true 整份替换'
            + '\n{"action":"world_new","name":"书名","entries":[{"key":"触发关键词","text":"词条内容","keys":"逗号分隔触发词,可空","const":false}]} —— 新建世界书'
            + '\n{"action":"world_add","worldId":"世界书id","entries":[同上]} —— 往已有世界书加词条'
            + '\n{"action":"world_bind","worldId":"世界书id","bind":true} —— 把世界书绑定/解绑到当前角色'
            + '\n{"action":"none","reply":"普通回复文字"} —— 只是聊天，不改任何东西'
            + '\n\n规则：动作要贴合用户意图；改角色卡时 sections 必须保留原有条目（除非用户要求删除）；一次只输出一个 JSON；拿不准就选 none 并用中文确认。'
            + '\n当前时间：' + new Date().toLocaleString('zh-CN');
    }

    // ───────── 调模型 ─────────
    async function ask(text) {
        if (typeof API_KEY === 'undefined' || !API_KEY) throw new Error('请先在设置里填 API Key');
        const msgs = [{ role: 'system', content: sysPrompt() }]
            .concat(S.msgs.slice(-10).map(m => ({ role: m.r === 'me' ? 'user' : 'assistant', content: m.t })))
            .concat([{ role: 'user', content: text }]);
        return await chatCompletion(msgs, 0.4);
    }

    // ───────── 解析助手输出 → 修改预览 ─────────
    function parseOut(out) {
        let t = String(out || '').replace(/```json|```/gi, '').trim();
        let j = null;
        const m = /\{[\s\S]*\}/.exec(t);
        if (m) { try { j = JSON.parse(m[0]); } catch (e) { } }
        if (!j) return { action: 'none', reply: out };
        if (!j.action) j.action = 'none';
        if (!j.reply && t && j.action === 'none') j.reply = out;
        return j;
    }

    // ───────── 执行修改（确认后） ─────────
    async function applyChange(j) {
        const cs = chars(), idx = cs.findIndex(c => c.id === S.charId);
        if (idx < 0) throw new Error('没有找到角色');
        const c = cs[idx];
        if (j.action === 'card') {
            const secs = (j.sections || []).filter(x => x && (x.v || x.t))
                .map(x => ({ g: String(x.g || ''), t: String(x.t || '未命名'), v: String(x.v || '') }));
            if (!secs.length) throw new Error('助手没有给出有效的分项');
            c.card = c.card || {};
            c.card.sections = secs;
            if (j.name) { c.card.Name = j.name; c.name = j.name; }
            saveCharsAll(cs);
            return '角色卡已更新，共 ' + secs.length + ' 项';
        }
        if (j.action === 'preset') {
            const p = presetOf(S.charId) || { items: [] };
            const items = (j.items || []).filter(x => x && x.text)
                .map(x => ({ name: String(x.name || '未命名').slice(0, 30), text: String(x.text), on: x.on !== false }));
            if (!items.length) throw new Error('助手没有给出有效的预设条目');
            p.items = j.replace ? items : p.items.concat(items);
            savePreset(S.charId, p);
            return '预设已' + (j.replace ? '替换' : '追加') + '，现有 ' + p.items.length + ' 条';
        }
        if (j.action === 'world_new') {
            const entries = normEntries(j.entries);
            if (!entries.length) throw new Error('助手没有给出有效的词条');
            const w = { id: 'world_' + Date.now() + Math.random().toString(36).slice(2, 5), name: String(j.name || '助手新建').slice(0, 20), data: { entries } };
            const ws = getWorlds(); ws.push(w); saveWorlds(ws);
            try { if (typeof renderWBList === 'function') renderWBList(); } catch (e) { }
            return '世界书「' + w.name + '」已创建，' + entries.length + ' 条词条';
        }
        if (j.action === 'world_add') {
            const w = getWorlds().find(x => x.id === j.worldId);
            if (!w) throw new Error('没有找到世界书 ' + j.worldId);
            const entries = normEntries(j.entries);
            if (!entries.length) throw new Error('助手没有给出有效的词条');
            w.data = w.data || {}; w.data.entries = (w.data.entries || []).concat(entries);
            const ws = getWorlds().map(x => x.id === w.id ? w : x); saveWorlds(ws);
            try { if (typeof renderWBList === 'function') renderWBList(); } catch (e) { }
            return '已往「' + w.name + '」加 ' + entries.length + ' 条词条';
        }
        if (j.action === 'world_bind') {
            const w = getWorlds().find(x => x.id === j.worldId);
            if (!w) throw new Error('没有找到世界书 ' + j.worldId);
            const ids = (c.worldIds || []).filter(id => id !== j.worldId);
            if (j.bind !== false) ids.push(j.worldId);
            c.worldIds = ids;
            saveCharsAll(cs);
            return (j.bind !== false ? '已绑定' : '已解绑') + '世界书「' + (w.name || j.worldId) + '」';
        }
        throw new Error('未知的修改类型');
    }
    function normEntries(list) {
        return (list || []).filter(e => e && String(e.text || '').trim()).map(e => {
            const o = { key: String(e.key || e.name || '词条').slice(0, 30), text: String(e.text), keys: String(e.keys || ''), cat: '设定' };
            if (e.const === true) o.keys0 = o.keys || o.key;
            return o;
        });
    }

    // ───────── 预设注入到聊天（hook 到 buildChatMessages 之后） ─────────
    // 凛凛机式预设：systemContent 组装完在消息队列最前面追加
    function hookPreset() {
        if (hookPreset._done) return; hookPreset._done = true;
        const orig = window.buildChatMessages;
        if (typeof orig !== 'function') return;
        window.buildChatMessages = function (userMessage, useHistory, charId, opts) {
            const arr = orig.apply(this, arguments);
            try {
                const p = presetOf(charId);
                if (p && p.items && p.items.some(it => it.on !== false && it.text)) {
                    const txt = p.items.filter(it => it.on !== false && it.text).map(it => it.text.trim()).join('\n');
                    if (txt && arr.length) arr.unshift({ role: 'system', content: '【角色预设（必须遵守）】\n' + txt });
                }
            } catch (e) { }
            return arr;
        };
    }

    // ───────── UI ─────────
    function ensure() {
        if ($('dskAApp')) return;
        const el = document.createElement('div'); el.id = 'dskAApp'; el.className = 'app-screen hidden';
        el.innerHTML = '<div class="app-header"><button id="dskABack">‹ 返回</button><span>小助手</span><button class="hdr-btn" id="dskAChar">选角色</button></div>'
            + '<div class="dskA-root" id="dskARoot">'
            + '<div class="dskA-chat" id="dskAChat"></div>'
            + '<div class="dskA-inrow"><input id="dskAIn" placeholder="让 TA 帮你改角色卡、预设、世界书…" autocomplete="off"><button id="dskASend">发送</button></div>'
            + '<div class="dskA-hint">试试：「把角色卡的说话习惯改成元气一点」「新建一本校园世界书，加 5 个词条」「给这个角色加一条预设：回复不超过 20 字」</div>'
            + '</div>';
        ($('callScreen') ? $('callScreen').parentElement : document.body).appendChild(el);
        $('dskABack').onclick = () => (typeof goHome === 'function' ? goHome() : openApp('chat'));
        $('dskAChar').onclick = pickChar;
        $('dskASend').onclick = send;
        $('dskAIn').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
        new MutationObserver(() => { if (!el.classList.contains('hidden')) { hookPreset(); render(); } }).observe(el, { attributes: true, attributeFilter: ['class'] });
        if (!$('dskAStyle')) {
            const st = document.createElement('style'); st.id = 'dskAStyle';
            st.textContent = '.dskA-root{display:flex;flex-direction:column;height:calc(100% - 48px)}.dskA-chat{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}'
                + '.dskA-msg{max-width:86%;padding:8px 12px;border-radius:14px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word}'
                + '.dskA-msg.me{align-self:flex-end;background:var(--accent,#8ec5fc);color:#fff}'
                + '.dskA-msg.ta{align-self:flex-start;background:rgba(255,255,255,.75);color:#333}'
                + '.dskA-msg.act{align-self:flex-start;background:#fff7e0;border:1px solid #f0d890;color:#5a4a10;cursor:pointer}'
                + '.dskA-inrow{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(0,0,0,.06)}'
                + '.dskA-inrow input{flex:1;border:none;border-radius:18px;padding:9px 14px;background:rgba(255,255,255,.8);font-size:14px;outline:none}'
                + '.dskA-inrow button{border:none;border-radius:18px;padding:9px 16px;background:var(--accent,#8ec5fc);color:#fff;font-size:14px}'
                + '.dskA-hint{padding:6px 14px 10px;font-size:11px;color:var(--text-sub,#999)}';
            document.head.appendChild(st);
        }
    }

    function pickChar() {
        const cs = chars(); if (!cs.length) { uiAlert('先去通讯录添加角色'); return; }
        uiChoose('让哪个角色来当小助手？', cs.map(c => ({ label: c.name || '未命名', v: c.id, primary: !S.charId || c.id === S.charId }))).then(id => {
            if (!id) return;
            S.charId = id; s('dskA_char', id);
            if (!store.getItem(chatKey())) addMsg('ta', '我是' + ((curChar() || {}).name || '小助手') + '，告诉我你想改什么：角色卡、预设还是世界书？');
            render();
        });
    }

    function render() {
        ensure();
        const box = $('dskAChat'); if (!box) return;
        box.innerHTML = S.msgs.map(m => {
            const cls = m.r === 'me' ? 'me' : (m.act ? 'act' : 'ta');
            let html = '<div class="dskA-msg ' + cls + '" data-i="' + S.msgs.indexOf(m) + '">' + esc(m.t) + '</div>';
            if (m.act) html += '<div class="dskA-msg ta" style="font-size:12px;color:#888">👆 点这条确认执行</div>';
            return html;
        }).join('');
        box.scrollTop = box.scrollHeight;
        box.querySelectorAll('.dskA-msg.act').forEach(el => {
            el.onclick = () => confirmExec(S.msgs[+el.dataset.i]);
        });
    }

    async function send() {
        const inp = $('dskAIn'), text = (inp.value || '').trim();
        if (!text || S.busy) return;
        if (!S.charId) { pickChar(); if (!S.charId) return; }
        inp.value = '';
        addMsg('me', text); render();
        S.busy = true;
        try {
            const out = await ask(text);
            const j = parseOut(out);
            if (j.action === 'none') addMsg('ta', String(j.reply || out));
            else {
                const sum = changeSummary(j);
                addMsg('act', '我要这样改：\n' + sum, { change: j });
            }
        } catch (e) { addMsg('ta', '出错了：' + (e && e.message || e)); }
        S.busy = false; render();
    }

    function changeSummary(j) {
        if (j.action === 'card') return '【角色卡】' + (j.name ? '改名为「' + j.name + '」，' : '') + (j.sections || []).length + ' 个分项：\n' + (j.sections || []).slice(0, 6).map(x => '· ' + (x.t || '') + '：' + String(x.v || '').slice(0, 40)).join('\n');
        if (j.action === 'preset') return '【预设】' + (j.replace ? '整份替换为 ' : '追加 ') + (j.items || []).length + ' 条：\n' + (j.items || []).map(x => '· [' + (x.on === false ? '关' : '开') + '] ' + (x.name || '') + '：' + String(x.text || '').slice(0, 40)).join('\n');
        if (j.action === 'world_new') return '【新建世界书「' + (j.name || '') + '」】' + (j.entries || []).length + ' 条词条：\n' + (j.entries || []).slice(0, 6).map(x => '· ' + (x.key || '') + '：' + String(x.text || '').slice(0, 40)).join('\n');
        if (j.action === 'world_add') return '【加词条】往世界书 ' + (j.worldId || '') + ' 加 ' + (j.entries || []).length + ' 条：\n' + (j.entries || []).slice(0, 6).map(x => '· ' + (x.key || '') + '：' + String(x.text || '').slice(0, 40)).join('\n');
        if (j.action === 'world_bind') return '【绑定】把世界书 ' + (j.worldId || '') + (j.bind === false ? ' 从当前角色解绑' : ' 绑定到当前角色');
        return String(j.reply || JSON.stringify(j).slice(0, 200));
    }

    async function confirmExec(m) {
        if (!m || !m.change || S.busy) return;
        if (!(await uiConfirm('确认按上面说的改吗？（改完可以在对应页面检查）'))) return;
        try {
            const msg = await applyChange(m.change);
            m.act = false; m.done = msg;
            addMsg('ta', '✅ ' + msg);
        } catch (e) { addMsg('ta', '执行失败：' + (e && e.message || e)); }
        render();
    }

    // ───────── 桌面入口 ─────────
    window.DeskA = {
        open: () => { ensure(); openApp('dskA'); if (!S.charId) { S.charId = store.getItem('dskA_char') || (typeof getActiveCharId === 'function' ? getActiveCharId() : null); } if (!S.msgs.length && S.charId) addMsg('ta', '我是' + ((curChar() || {}).name || '小助手') + '，告诉我你想改什么：角色卡、预设还是世界书？'); render(); hookPreset(); }
    };
    hookPreset();

    function installIcon() {
        if (typeof HOME_APPS !== 'undefined' && HOME_APPS && !HOME_APPS.some(a => a.id === 'dskA')) {
            HOME_APPS.splice(HOME_APPS.findIndex(a => a.id === 'workshop') + 1, 0,
                { id: 'dskA', name: '小助手', cls: 'dskA-icon', face: '(✿◡‿◡)', go: () => window.DeskA.open() });
            try { const h = JSON.parse(store.getItem('homeLayout') || 'null'); if (h && h.items && !h.items.some(i => i.t === 'a' && i.id === 'dskA')) { h.items.push({ t: 'a', id: 'dskA', page: 1 }); saveHome(h); } } catch (e) { }
        }
    }
    function boot() { try { installIcon(); } catch (e) { } }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
