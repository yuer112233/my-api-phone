/* memory-palace.js —— 记忆宫殿（向量化长期记忆）
 *
 * 移植自 SullyOS 记忆宫殿的核心思维框架，目的：让角色「不失忆」。
 * 不搬图片/UI，只搬逻辑：
 *   ① 七个房间（仿脑区）：客厅 / 卧室 / 书房 / 用户房 / 自我房 / 阁楼 / 窗台
 *   ② 聊天缓冲 → LLM 提取成结构化记忆（分房间 + 重要性 + 情绪 + 标签）
 *   ③ 向量化存储（Embedding API，可在设置里配）+ 余弦相似度检索
 *   ④ 按房间权重 × 时近性 × 重要性打分，取最相关的若干条注入 System Prompt
 *   ⑤ 没配置向量模型时自动降级为相邻字相似度，照样能用
 *
 * 数据存在每个角色的 c.palace = { nodes:[], seq, upTo } 里，不影响原有记忆账本。
 * 出错只影响本模块。总开关：store 里的 palaceOn（设置里可关）。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => escapeHtml(String(s == null ? '' : s));
    const sget = (k, d) => { try { const v = store.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
    const sset = (k, v) => { try { store.setItem(k, v); } catch (e) {} };
    const on = () => sget('palaceOn', '1') !== '0';
    const DAY = 864e5, p2 = (n) => String(n).padStart(2, '0');
    const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

    // ================= 七个房间 =================
    const ROOMS = ['living_room', 'bedroom', 'study', 'user_room', 'self_room', 'attic', 'windowsill'];
    const ROOM_CFG = {
        living_room: { label: '客厅', desc: '日常闲聊、近期互动', cap: 200, decay: 0.9972, sim: 0.50, rec: 0.30, imp: 0.20 },
        bedroom:     { label: '卧室', desc: '亲密情感、深层羁绊', cap: null, decay: 0.9995, sim: 0.60, rec: 0.10, imp: 0.30 },
        study:       { label: '书房', desc: '工作学习、技能成长', cap: null, decay: 0.9995, sim: 0.55, rec: 0.15, imp: 0.30 },
        user_room:   { label: '用户房', desc: '用户个人信息、习惯', cap: null, decay: 0.9995, sim: 0.55, rec: 0.15, imp: 0.30 },
        self_room:   { label: '自我房', desc: '角色自我认同、演变', cap: null, decay: null,   sim: 0.55, rec: 0.15, imp: 0.30 },
        attic:       { label: '阁楼', desc: '未消化的困惑、潜意识', cap: null, decay: null,   sim: 0.70, rec: 0.00, imp: 0.30 },
        windowsill:  { label: '窗台', desc: '期盼、目标、憧憬',     cap: null, decay: null,   sim: 0.55, rec: 0.15, imp: 0.30 }
    };
    const MOODS = ['happy', 'sad', 'angry', 'anxious', 'tender', 'excited', 'peaceful', 'confused', 'hurt', 'grateful', 'nostalgic', 'neutral'];

    function fixRoom(r) { return ROOM_CFG[r] ? r : 'living_room'; }

    // ================= 文本相似度（降级用） =================
    const norm = (s) => String(s || '').toLowerCase().replace(/[\s\u3000，。！？、；：,.!?;:~…·"'“”‘’（）()\[\]【】「」《》\-—_*]+/g, '');
    function grams(s) { const t = norm(s), g = new Set(); for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2)); if (t.length === 1) g.add(t); return g; }
    function inter(a, b) { let n = 0; const s = a.size < b.size ? a : b, l = s === a ? b : a; s.forEach((x) => { if (l.has(x)) n++; }); return n; }
    const jac = (a, b) => { const n = inter(a, b); return n / Math.max(1, a.size + b.size - n); };

    // ================= 余弦相似度 =================
    function cosine(a, b) {
        if (!a || !b || a.length !== b.length) return 0;
        let dot = 0, na = 0, nb = 0;
        for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
        const d = Math.sqrt(na) * Math.sqrt(nb);
        return d === 0 ? 0 : dot / d;
    }

    // ================= 向量模型配置 =================
    function palaceCfg() {
        const g = (k) => String(store.getItem(k) || '').trim();
        let base = g('embedUrl');
        if (!base) base = API_URL;
        // 把聊天地址转成 embeddings 地址
        try {
            const u = new URL(base);
            let p = u.pathname.replace(/\/+$/, '');
            p = p.replace(/\/(chat\/completions?|embeddings|models)$/, '');
            if (!/\/v\d+/i.test(p) && p === '') p = '/v1';
            base = u.origin + p + '/embeddings' + u.search;
        } catch (e) {}
        return {
            url: base,
            key: cleanApiKey(g('embedKey')).key || API_KEY,
            model: g('embedModel') || '',
            threshold: parseFloat(sget('palaceThreshold', '0.3')) || 0.3,
            topK: parseInt(sget('palaceTopK', '12'), 10) || 12
        };
    }
    function embedReady() { const c = palaceCfg(); return !!(c.key && c.model && c.url); }

    async function embed(text) {
        const c = palaceCfg();
        if (!c.key || !c.model) return null;
        try {
            const r = await apiFetch(c.url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key },
                body: JSON.stringify({ model: c.model, input: text, encoding_format: 'float' })
            });
            if (!r.ok) return null;
            const j = await r.json();
            const arr = j && j.data && j.data[0] && j.data[0].embedding;
            return arr ? Array.from(arr) : null;
        } catch (e) { return null; }
    }

    // ================= 记忆节点存取 =================
    function palaceOf(c) {
        if (!c.palace) c.palace = { nodes: [], seq: 0, upTo: 0 };
        if (!c.palace.nodes) c.palace.nodes = [];
        if (!c.palace.seq) c.palace.seq = 0;
        if (c.palace.upTo == null) c.palace.upTo = 0;
        return c.palace;
    }
    function nodesOf(c) { return palaceOf(c).nodes; }
    async function save(charId, fn) {
        const cs = getChars(), cc = cs.find((x) => x.id === charId);
        if (!cc) return; fn(cc); saveChars(cs);
    }

    // ================= 检索 =================
    // 查询向量缓存：聊天前由 cacheQuery() 预先 embed 用户消息，contextTail 同步读取，避免把 contextTail 改成 async
    const MP = { q: '', cid: null, qvec: null };
    async function cacheQuery(text) {
        MP.qvec = null;
        const t = String(text || '').slice(0, 2000); if (!t) return;
        if (embedReady()) { try { MP.qvec = await embed(t); } catch (e) { MP.qvec = null; } }
    }
    function recall(c, query, scene) {
        const L = nodesOf(c); if (!L.length) return [];
        const cfg = palaceCfg(), now = Date.now(), qvec = MP.qvec;
        const qg = grams(query);
        const ind = c.memSync === false && scene, sc = scene === 'offline' ? 'off' : 'on';
        const vis = (x) => !ind || !x.sc || x.sc === 'both' || x.sc === sc;
        const scored = L.filter(vis).map((n) => {
            const r = ROOM_CFG[fixRoom(n.room)];
            let sim;
            if (n.vec && qvec) sim = cosine(n.vec, qvec);
            else sim = jac(grams(n.content), qg);
            if (sim < cfg.threshold && !n.pin && (n.vec && qvec)) return null;
            const ageH = Math.max(0, (now - (n.ts || now)) / 36e5);
            const recency = r.decay == null ? 1 : Math.pow(r.decay, ageH);
            const imp = (n.importance || 1) / 10;
            const pin = n.pinnedUntil && n.pinnedUntil > now ? 1 : 0;
            const raw = sim * r.sim + recency * r.rec + imp * r.imp + pin * 0.5;
            return { n: n, raw: raw };
        }).filter(Boolean).sort((a, b) => b.raw - a.raw);
        return scored.slice(0, cfg.topK).map((x) => { x.n.accessCount = (x.n.accessCount || 0) + 1; x.n.lastAccess = now; return x.n; });
    }

    // ================= 注入格式 =================
    function ageLabel(ts) {
        if (!ts) return '';
        const now = Date.now(), m = Math.round((now - ts) / 60000);
        if (m < 2) return '刚刚'; if (m < 60) return m + '分钟前';
        const dd = Math.round((now - ts) / DAY);
        if (dd === 0) return '今天'; if (dd === 1) return '昨天'; if (dd < 7) return dd + '天前';
        if (dd < 30) return Math.round(dd / 7) + '周前'; if (dd < 365) return Math.round(dd / 30) + '个月前';
        return Math.round(dd / 365) + '年前';
    }
    function fmtNode(n) {
        const r = ROOM_CFG[fixRoom(n.room)];
        const date = n.ts ? '（' + ageLabel(n.ts) + '）' : '';
        const imp = n.importance ? ' · 重要性' + n.importance : '';
        const mood = n.mood ? ' · ' + n.mood : '';
        return '**[' + r.label + ' · ' + r.desc + ']**' + date + imp + mood + '\n' + n.content;
    }
    function palaceBlock(c, scene, q) {
        if (!on() || !c) return '';
        const query = (q || '') + ' ' + ((c.chatHistory || []).slice(-3).map((m) => String(m.content || '')).join(' '));
        const hits = recall(c, query.slice(0, 800), scene);
        if (!hits.length) return '';
        const text = hits.map(fmtNode).join('\n\n').slice(0, 2200);
        return '\n\n【记忆宫殿】这是你脑子里存着的、和现在聊的有关的记忆（按相关度排好的）。像真人回忆一样自然地用上，别逐条复述，也别说「我的记忆里」；没提到的细节不要编。\n' + text;
    }

    // ================= LLM 提取 =================
    const MARK = [[/^\[(?:语音消息|语音)\]/, '（语音）'], [/^\[(?:位置分享|位置)\]/, '（位置）'], [/^\[转账\]/, '（转账）'], [/^\[红包\]/, '（红包）'], [/^\[图片:([^\]]*)\]/, '（图片：$1）'], [/^\[表情包:[^\]]*\]/, '（表情包）'], [/^\[文件:[^\]]*\]([^\n]*)/, '（TA 发来文件：$1）']];
    function lineOf(m, name) {
        let t = String(m.content == null ? '' : m.content);
        MARK.forEach((x) => { t = t.replace(x[0], x[1]); });
        t = t.replace(/\s+/g, ' ').slice(0, 300);
        const d = new Date(m.ts || Date.now());
        return '[' + d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + '] ' + (m.role === 'user' ? '我' : name) + '：' + t;
    }
    function extractionPrompt(c, lines, label) {
        const name = c.name || 'TA';
        return '你是' + name + '的记忆整理官，只输出 JSON 数组。\n'
            + '下面是「我」和' + name + '的' + label + '，请整理成记忆宫殿的条目。\n'
            + '当前时间：' + timeContext() + '（今天 ' + todayStr() + '）\n\n'
            + '规则：\n'
            + '1. 第一人称叙事：用' + name + '的「我」视角记录，用户用「TA」称呼。保持完整事件脉络。\n'
            + '2. 重要性 importance（1-10）控制长度：1-5 写 15-50 字事实；6-7 写 60-120 字含感受；8-10 写 100-200 字完整叙事（起因→经过→我的感受）。\n'
            + '3. 房间 room 分配：\n'
            + '   - living_room：纯日常琐事（天气、吃啥、随口吐槽，不涉及重要人际关系和深层情感）\n'
            + '   - bedroom：我和 TA 之间的亲密情感、深层羁绊、感动时刻\n'
            + '   - study：工作、学习、技能、职业\n'
            + '   - user_room：关于 TA 的一切个人信息、习惯、喜好、性格，以及 TA 的家人朋友同事相关的一切人际事件\n'
            + '   - self_room：我自身的成长、认同变化\n'
            + '   - attic：未解决的矛盾、困惑、受到的伤害\n'
            + '   - windowsill：我的期盼、我们的目标、对未来的憧憬\n'
            + '4. 情绪 mood 选一个：' + MOODS.join('/') + '\n'
            + '5. tags：2-5 个关键词\n'
            + '6. date：该事件实际发生的日期 YYYY-MM-DD（看每条消息前的时间戳），跨日要分别标。\n'
            + '7. pinDays（可选）：有时效性近期需持续记住的信息（如「TA 这周出差」「TA 后天考试」），填 1-30 天；长期事实不填。\n'
            + '8. 一个话题通常提取 1-5 条，不要把每句话都变记忆；寒暄闲聊不记。\n\n'
            + '新内容（每行前是发生时间）：\n' + lines.join('\n') + '\n\n'
            + '只输出 JSON 数组，每条：{"content":"第一人称叙事","room":"living_room|bedroom|study|user_room|self_room|attic|windowsill","importance":1-10,"mood":"happy","tags":["关键词"],"date":"YYYY-MM-DD","pinDays":可选数字}。没有就输出 []。';
    }
    async function runExtract(c, lines, label) {
        try {
            const out = await (window.memCompletion || chatCompletion)([
                { role: 'system', content: '你是对话记忆整理助手，只输出 JSON。' },
                { role: 'user', content: extractionPrompt(c, lines, label) }
            ], 0.3);
            const arr = parseJSONLoose(out);
            return Array.isArray(arr) ? arr : null;
        } catch (e) { return null; }
    }

    // ================= 整理（消化聊天 → 提取 → 向量化 → 入库） =================
    const busy = {}, failAt = {};
    const EVERY_N = () => { try { return Math.max(8, (window.XFloor ? XFloor.every() : 4) * 4); } catch (e) { return 16; } };

    async function digest(charId, force) {
        if (!on() || !API_KEY || busy[charId]) return 0;
        if (!force && Date.now() - (failAt[charId] || 0) < 5 * 60000) return 0;
        let c = getChar(charId); if (!c) return 0;
        busy[charId] = 1; let n = 0;
        try {
            for (let round = 0; round < (force ? 3 : 1); round++) {
                c = getChar(charId); if (!c) break;
                const H = c.chatHistory || [], p = palaceOf(c);
                let up = Math.min(p.upTo || 0, H.length);
                if (p.upTo === 0 && !p.nodes.length) up = Math.max(0, H.length - 60);
                const batch = []; let end = up;
                for (let i = up; i < H.length && batch.length < Math.max(40, EVERY_N()); i++) {
                    end = i + 1; const m = H[i];
                    if ((m.role === 'user' || m.role === 'assistant') && !m.recalled && !m.noMem) batch.push(m);
                }
                if (!batch.length || (!force && batch.length < EVERY_N())) break;
                const lines = batch.map((m) => lineOf(m, c.name));
                const arr = await runExtract(c, lines, '聊天记录');
                if (!arr) throw new Error('parse');
                const newNodes = [];
                for (const it of arr) {
                    const content = clip(it && it.content, 400); if (!content) continue;
                    const room = fixRoom(it && it.room);
                    const imp = Math.max(1, Math.min(10, parseInt(it && it.importance, 10) || 5));
                    const mood = MOODS.indexOf(it && it.mood) >= 0 ? it.mood : 'neutral';
                    const tags = Array.isArray(it && it.tags) ? it.tags.slice(0, 5).map((x) => String(x)).filter(Boolean) : [];
                    p.seq = (p.seq || 0) + 1;
                    const node = {
                        id: 'p' + p.seq, content: content, room: room, tags: tags,
                        importance: imp, mood: mood, vec: null, ts: Date.now(),
                        accessCount: 0, lastAccess: 0, sc: 'both'
                    };
                    if (it.date && /^\d{4}-\d{2}-\d{2}$/.test(String(it.date))) {
                        const dd = new Date(it.date + 'T00:00:00'); if (!isNaN(dd)) node.ts = dd.getTime();
                    }
                    if (it.pinDays && it.pinDays > 0) node.pinnedUntil = Date.now() + Math.min(30, it.pinDays) * DAY;
                    // 去重：和已有某条太像就跳过
                    const g = grams(content), dup = p.nodes.find((x) => jac(grams(x.content), g) >= 0.6);
                    if (dup) continue;
                    p.nodes.push(node); newNodes.push(node);
                }
                // 向量化
                if (embedReady() && newNodes.length) {
                    for (const nd of newNodes) {
                        const v = await embed(nd.content);
                        if (v) nd.vec = v;
                    }
                }
                // 客厅超容量淘汰
                const lr = p.nodes.filter((x) => x.room === 'living_room');
                if (lr.length > 200) {
                    const now = Date.now();
                    lr.sort((a, b) => {
                        const ra = ((a.importance || 1) * 0.5) * Math.pow(0.9972, (now - (a.ts || now)) / 36e5);
                        const rb = ((b.importance || 1) * 0.5) * Math.pow(0.9972, (now - (b.ts || now)) / 36e5);
                        return ra - rb;
                    });
                    const drop = lr.slice(0, lr.length - 200).map((x) => x.id);
                    p.nodes = p.nodes.filter((x) => !drop.includes(x.id));
                }
                p.upTo = end; p.ts = Date.now();
                await save(charId, (cc) => { cc.palace = p; });
                n += newNodes.length;
                if (end >= H.length) break;
            }
        } catch (e) { failAt[charId] = Date.now(); }
        busy[charId] = 0; try { paintPalace(); } catch (e) {} return n;
    }

    // ================= 挂接 =================
    const hooked = {};
    function hook(name, make) {
        try {
            if (hooked[name]) return;
            const old = window[name]; if (typeof old !== 'function') return;
            const nf = make(old); nf.__palace = 1; window[name] = nf; hooked[name] = 1;
        } catch (e) {}
    }
    function install() {
        hook('contextTail', (old) => function (c, scene) {
            let t = old.apply(this, arguments);
            try { if (c && on()) t += palaceBlock(c, scene, MP.q); } catch (e) {}
            return t;
        });
        hook('buildChatMessages', (old) => function (userMessage, useHistory, charId) {
            MP.q = String(userMessage || ''); let r;
            try { r = old.apply(this, arguments); } finally { MP.q = ''; MP.qvec = null; }
            return r;
        });
        hook('callPersona', (old) => function (charId, task) { MP.q = String(task || ''); try { return old.apply(this, arguments); } finally { MP.q = ''; MP.qvec = null; } });
        hook('maybeSummarize', (old) => function (charId) {
            try { setTimeout(() => digest(charId, false), 2000); } catch (e) {}
            return old.apply(this, arguments);
        });
    }

    // ================= 界面：记忆宫殿 =================
    let viewChar = null, viewRoom = 'all';
    function paintPalace() {
        const box = $('palaceBox'); if (!box || !viewChar) return;
        const c = getChar(viewChar); if (!c) { box.innerHTML = '<div class="stg-empty">没有这个角色</div>'; return; }
        const p = palaceOf(c), L = p.nodes.slice();
        const rooms = ['all'].concat(ROOMS);
        const list = viewRoom === 'all' ? L : L.filter((x) => x.room === viewRoom);
        list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
        const counts = {}; ROOMS.forEach((r) => counts[r] = L.filter((x) => x.room === r).length);
        const roomBtn = (r) => {
            const cfg = ROOM_CFG[r], active = viewRoom === r ? ' style="font-weight:bold"' : '';
            return '<button class="ghost" data-room="' + r + '"' + active + '>' + cfg.label + '(' + counts[r] + ')</button>';
        };
        const pend = Math.max(0, (c.chatHistory || []).length - (p.upTo || 0));
        box.innerHTML = '<p class="hint-line">' + esc(c.name) + ' 的记忆宫殿 · 共 ' + L.length + ' 条记忆 · 还有 ' + pend + ' 楼聊天没整理' + (busy[c.id] ? ' · 正在整理…' : '') + '</p>'
            + '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px">'
            + '<button class="ghost" data-room="all"' + (viewRoom === 'all' ? ' style="font-weight:bold"' : '') + '>全部(' + L.length + ')</button>'
            + ROOMS.map(roomBtn).join('') + '</div>'
            + '<div class="cell-group">' + (list.length ? list.map((n) => {
                const r = ROOM_CFG[fixRoom(n.room)];
                return '<div class="cell-item" style="display:block;cursor:default"><div style="font-size:12px;color:var(--text-sub)">[' + r.label + '] ' + (n.mood || '') + (n.importance ? ' · 重要性' + n.importance : '') + (n.ts ? ' · ' + ageLabel(n.ts) : '') + (n.pinnedUntil && n.pinnedUntil > Date.now() ? ' · 📌置顶' : '') + (n.vec ? '' : ' · 未向量化') + '</div><div style="margin-top:2px;white-space:pre-wrap">' + esc(n.content) + '</div><div style="margin-top:4px"><button class="ghost" data-del="' + esc(n.id) + '">删除</button></div></div>';
            }).join('') : '<div class="stg-empty">这个房间还没有记忆。聊上一段后会自动整理，也可以点下面「立即整理」。</div>') + '</div>'
            + '<div class="stg-btns" style="margin-top:8px"><button class="ghost" data-a="now">立即整理</button><button class="ghost" data-a="add">手动加一条</button><button class="ghost" data-a="clr">清空宫殿</button><button class="ghost" data-a="vec">重新向量化</button></div>'
            + '<p class="hint-line">记忆宫殿会按和当前话题的相关度（向量相似度）挑最相关的记忆带给 TA。没配向量模型时用文字相似度降级。</p>';
    }
    async function onPalace(e) {
        const t = e.target;
        if (t.dataset && t.dataset.room) { viewRoom = t.dataset.room; paintPalace(); return; }
        const c = getChar(viewChar); if (!c) return;
        if (t.dataset && t.dataset.del) {
            if (!(await uiConfirm('删除这条记忆？'))) return;
            await save(viewChar, (cc) => { cc.palace.nodes = (cc.palace.nodes || []).filter((x) => x.id !== t.dataset.del); });
            paintPalace(); return;
        }
        const a = t.dataset && t.dataset.a; if (!a) return;
        if (a === 'now') { t.disabled = true; t.textContent = '整理中…'; const n = await digest(viewChar, true); uiAlert(n ? '整理好了，新增 ' + n + ' 条' : '暂时没有新内容可整理', 1800); paintPalace(); return; }
        if (a === 'add') {
            const v = await uiPrompt('加一条记忆（一句话，第一人称「我」视角）：', '');
            if (!v || !String(v).trim()) return;
            const room = await uiPrompt('放到哪个房间？(' + ROOMS.join('/') + '，默认 living_room)', 'living_room');
            await save(viewChar, (cc) => {
                const p = palaceOf(cc); p.seq = (p.seq || 0) + 1;
                p.nodes.push({ id: 'p' + p.seq, content: clip(v, 400), room: fixRoom(room), tags: [], importance: 5, mood: 'neutral', vec: null, ts: Date.now(), accessCount: 0, lastAccess: 0, sc: 'both' });
            });
            paintPalace(); return;
        }
        if (a === 'clr') { if (!(await uiConfirm('清空这个角色的整个记忆宫殿？聊天记录和其他记忆不受影响。', { ok: '清空' }))) return; await save(viewChar, (cc) => { cc.palace = { nodes: [], seq: 0, upTo: (cc.chatHistory || []).length }; }); paintPalace(); return; }
        if (a === 'vec') {
            if (!embedReady()) { uiAlert('先在设置里配好向量模型（地址 / Key / 模型名）'); return; }
            t.disabled = true; t.textContent = '向量化中…';
            let done = 0;
            await save(viewChar, (cc) => { const p = palaceOf(cc); p.nodes.forEach((n) => { if (!n.vec) done++; }); });
            const cs = getChars(), cc = cs.find((x) => x.id === viewChar);
            if (cc) {
                for (const n of cc.palace.nodes) { if (!n.vec) { const v = await embed(n.content); if (v) { n.vec = v; } } }
                saveChars(cs);
            }
            uiAlert('向量化完成（' + done + ' 条）', 1500); paintPalace(); return;
        }
    }
    window.openPalace = function (charId) {
        viewChar = charId || (typeof currentChatCharId !== 'undefined' ? currentChatCharId : null) || getActiveCharId();
        viewRoom = 'all';
        if (!viewChar) { uiAlert('先选一个角色'); return; }
        stageOpen('记忆宫殿', (b) => { b.innerHTML = '<div id="palaceBox"></div>'; const box = $('palaceBox'); paintPalace(); box.addEventListener('click', onPalace); }, () => { viewChar = null; });
    };
    function buildEntry() {
        const anchor = $('mpEntry') || $('memStatus'); if (!anchor || $('palaceEntry')) return;
        const d = document.createElement('div'); d.id = 'palaceEntry'; d.className = 'cell-group'; d.style.marginTop = '10px';
        d.innerHTML = '<div class="cell-item" style="cursor:pointer"><span>记忆宫殿（向量长期记忆）</span><span class="cell-arrow">›</span></div>';
        d.firstChild.onclick = () => window.openPalace(); anchor.insertAdjacentElement('afterend', d);
    }

    install();
    setTimeout(() => { install(); buildEntry(); }, 1500);
    setTimeout(buildEntry, 2500);
    window.MemPalace = { digest: digest, recall: recall, palaceBlock: palaceBlock, palaceCfg: palaceCfg, embed: embed, cosine: cosine, cacheQuery: cacheQuery };
})();
