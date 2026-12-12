/* memory-palace.js —— 记忆宫殿 v2（向量长期记忆 · 全自动）
 *
 * 对照 SullyOS / CleyOS 原版补齐"省心 + 不失忆"的四个核心机制：
 *   ① 房间铭牌 RoomPlate：每个房间沉淀出常驻认知（≤50字/条），永远带在提示词里，
 *      这是"角色不失忆"最关键的一层——不用检索也不会忘掉你是谁、我们是什么关系。
 *   ② 巩固 Consolidation：艾宾浩斯衰减 + 重要性下限；客厅里重要的自动晋升卧室，
 *      客厅满了把最不重要的沉进阁楼（不删除）。
 *   ③ 混合检索 HybridSearch：向量 85% + BM25 15%，再乘房间权重 / 时近性 / 重要性 / 熟悉度。
 *   ④ 约定追踪 Anticipation：答应过的事记在窗台，到期会提醒；7 天后变人生锚点。
 *
 * 全自动：聊几轮就自己消化，不用用户点任何按钮。
 * 数据存在每个角色的 c.palace 里，不影响原有记忆账本。
 * 总开关：store 里的 palaceOn（设置里可关）。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => escapeHtml(String(s == null ? '' : s));
    const sget = (k, d) => { try { const v = store.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
    const on = () => sget('palaceOn', '1') !== '0';
    const DAY = 864e5, HOUR = 36e5;
    const p2 = (n) => String(n).padStart(2, '0');
    const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

    // ================= 七个房间 =================
    const ROOMS = ['living_room', 'bedroom', 'study', 'user_room', 'self_room', 'attic', 'windowsill'];
    const ROOM_CFG = {
        living_room: { label: '客厅', desc: '日常闲聊、近期互动', cap: 200,  decay: 0.9972, w: [0.50, 0.30, 0.20], floor: 0.80 },
        bedroom:     { label: '卧室', desc: '亲密情感、深层羁绊', cap: null, decay: 0.9995, w: [0.60, 0.10, 0.30], floor: 0.90 },
        study:       { label: '书房', desc: '工作学习、技能成长', cap: null, decay: 0.9995, w: [0.55, 0.15, 0.30], floor: 0.90 },
        user_room:   { label: '用户房', desc: '用户个人信息、习惯', cap: null, decay: 0.9995, w: [0.55, 0.15, 0.30], floor: 0.90 },
        self_room:   { label: '自我房', desc: '角色自我认同、演变', cap: null, decay: null,   w: [0.55, 0.15, 0.30], floor: 1.00 },
        attic:       { label: '阁楼', desc: '未消化的困惑、潜意识', cap: null, decay: null, w: [0.70, 0.00, 0.30], floor: 1.00 },
        windowsill:  { label: '窗台', desc: '期盼、目标、憧憬', cap: null, decay: null,     w: [0.55, 0.15, 0.30], floor: 1.00 }
    };
    const MOODS = ['happy', 'sad', 'angry', 'anxious', 'tender', 'excited', 'peaceful', 'confused', 'hurt', 'grateful', 'nostalgic', 'neutral'];
    const fixRoom = (r) => (ROOM_CFG[r] ? r : 'living_room');

    // ================= 房间铭牌配置（对照原版 roomPlateCore） =================
    const PLATE_ROOMS = ['user_room', 'self_room', 'bedroom', 'study'];
    const PLATE_CAP = { user_room: 12, self_room: 10, bedroom: 10, study: 8 };
    const PLATE_TITLE = { user_room: 'TA的事', self_room: '我是谁', bedroom: '我们之间', study: '我的领域' };
    const PLATE_PREFIX = { user_room: 'U', self_room: 'R', bedroom: 'B', study: 'S' };
    const PLATE_TARGET = 50, PLATE_HARD = 90;
    // 卧室兜底：拦"给关系下定义"的条目（窄匹配，宁可漏过不可误杀）
    const BEDROOM_LABEL_RE = /我们(?:现在|如今|已经)?(?:是|算是|成了|成为|变成)[^，。；！？]{0,8}(?:恋人|情侣|男女朋友|男朋友|女朋友|夫妻|朋友|兄妹|姐弟|家人|知己|暧昧)/;

    // ================= 文本相似度 =================
    const norm = (s) => String(s || '').toLowerCase().replace(/[\s\u3000，。！？、；：,.!?;:~…·"'“”‘’（）()\[\]【】「」《》\-—_*]+/g, '');
    function grams(s) { const t = norm(s), g = []; for (let i = 0; i < t.length - 1; i++) g.push(t.slice(i, i + 2)); if (t.length === 1) g.push(t); return g; }
    function jac(a, b) { const A = new Set(a), B = new Set(b); let n = 0; A.forEach((x) => { if (B.has(x)) n++; }); return n / Math.max(1, A.size + B.size - n); }

    // 轻量索引只留在内存里：一次构建，之后按查询词读取倒排表。
    // 向量用 12 位局部敏感哈希先分桶，避免每轮对几千条向量逐一做余弦。
    const IDX = new WeakMap();
    const BOX_LIVE_COMPRESS = 4, BOX_LIVE_CAP = 15, BOX_EVENT_CAP = 12;
    function vecSig(v) {
        if (!v || !v.length) return 0;
        let h = 0;
        for (let i = 0; i < 12; i++) {
            const a = (i * 131 + 17) % v.length, b0 = (i * 277 + 53) % v.length, b = b0 === a ? (b0 + 1) % v.length : b0;
            if ((v[a] || 0) >= (v[b] || 0)) h |= (1 << i);
        }
        return h;
    }
    function boxOf(p, id) { return (p.boxes || []).find((b) => b.id === id); }
    function indexBoxMeta(x, p, b) {
        if (!b) return;
        const tokens = new Set(grams(b.name + ' ' + (b.tags || []).join(' ')));
        b.liveMemoryIds.concat(b.archivedMemoryIds || []).forEach((id) => {
            const d = x.docs.get(id); if (d) d.tf.forEach((v, k) => tokens.add(k));
        });
        tokens.forEach((t) => { let a = x.boxPost.get(t); if (!a) { a = new Set(); x.boxPost.set(t, a); } a.add(b.id); });
    }
    function indexAdd(x, p, n) {
        if (!n || x.docs.has(n.id)) return;
        const text = n.content + ' ' + (n.tags || []).join(' ');
        const tf = new Map(); grams(text).forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
        const d = { n: n, tf: tf, len: grams(text).length || 1 };
        x.docs.set(n.id, d); x.nodeMap.set(n.id, n); x.total += d.len;
        const key = norm(n.content); if (!x.exact.has(key)) x.exact.set(key, n);
        tf.forEach((v, t) => { let a = x.post.get(t); if (!a) { a = new Set(); x.post.set(t, a); } a.add(n.id); });
        if (n.vec) {
            const s = vecSig(n.vec); let a = x.vec.get(s); if (!a) { a = new Set(); x.vec.set(s, a); } a.add(n.id);
        }
        if (n.eventBoxId) indexBoxMeta(x, p, boxOf(p, n.eventBoxId));
    }
    function ensureIndex(p) {
        let x = IDX.get(p); if (x) return x;
        x = { docs: new Map(), nodeMap: new Map(), post: new Map(), boxPost: new Map(), vec: new Map(), exact: new Map(), total: 0, recent: [], important: [] };
        p.nodes.forEach((n) => indexAdd(x, p, n));
        (p.boxes || []).forEach((b) => indexBoxMeta(x, p, b));
        x.recent = p.nodes.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 30).map((n) => n.id);
        x.important = p.nodes.filter((n) => !n.archived && !n.isBoxSummary).sort((a, b) => (b.importance || 0) - (a.importance || 0) || (b.ts || 0) - (a.ts || 0)).slice(0, 30).map((n) => n.id);
        IDX.set(p, x); return x;
    }
    function relatedIds(x, text, cap) {
        const terms = Array.from(new Set(grams(text))).map((t) => ({ t: t, a: x.post.get(t) })).filter((z) => z.a).sort((a, b) => a.a.size - b.a.size);
        const out = new Set(), limit = cap || 500;
        for (const z of terms) {
            if (z.a.size > Math.max(900, x.docs.size * 0.3) && out.size) continue;
            for (const id of z.a) { out.add(id); if (out.size >= limit) break; }
            if (out.size >= limit) break;
        }
        return out;
    }
    function lexicalScores(x, ids, query) {
        const q = Array.from(new Set(grams(query))), out = {}, N = Math.max(1, x.docs.size), avg = x.total / N || 1;
        ids.forEach((id) => {
            const d = x.docs.get(id); if (!d) return;
            let s = 0;
            q.forEach((t) => {
                const f = d.tf.get(t) || 0, post = x.post.get(t); if (!f || !post) return;
                const idf = Math.log(1 + (N - post.size + 0.5) / (post.size + 0.5));
                s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg));
            });
            if (s) out[id] = s;
        });
        return out;
    }
    function vectorIds(x, qvec) {
        const out = new Set(); if (!qvec) return out;
        const s = vecSig(qvec), sigs = [s]; for (let i = 0; i < 12; i++) sigs.push(s ^ (1 << i));
        sigs.forEach((k) => { const a = x.vec.get(k); if (a) a.forEach((id) => { if (out.size < 600) out.add(id); }); });
        return out;
    }
    function routeBoxes(x, p, query) {
        const q = Array.from(new Set(grams(query))), count = new Map();
        q.map((t) => ({ t: t, a: x.boxPost.get(t) })).filter((z) => z.a).sort((a, b) => a.a.size - b.a.size).slice(0, 40).forEach((z) => {
            z.a.forEach((id) => count.set(id, (count.get(id) || 0) + 1));
        });
        return Array.from(count.entries()).map(([id, hits]) => ({ b: boxOf(p, id), score: hits / Math.max(1, Math.min(q.length, 16)) }))
            .filter((z) => z.b).sort((a, b) => b.score - a.score || (b.b.updatedAt || 0) - (a.b.updatedAt || 0)).slice(0, 3);
    }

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
    const embedReady = () => { const c = palaceCfg(); return !!(c.key && c.model && c.url); };

    async function embed(text) {
        const c = palaceCfg();
        if (!c.key || !c.model) return null;
        try {
            const r = await apiFetch(c.url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key },
                body: JSON.stringify({ model: c.model, input: String(text || '').slice(0, 2000), encoding_format: 'float' })
            });
            if (!r.ok) return null;
            const j = await r.json();
            const arr = j && j.data && j.data[0] && j.data[0].embedding;
            return arr ? Array.from(arr) : null;
        } catch (e) { return null; }
    }

    // ================= 存储 =================
    function palaceOf(c) {
        if (!c.palace) c.palace = {};
        const p = c.palace;
        if (!p.nodes) p.nodes = [];
        if (!p.boxes) p.boxes = [];
        if (!p.boxSeq) p.boxSeq = 0;
        if (!p.seq) p.seq = 0;
        if (p.upTo == null) p.upTo = 0;
        if (!p.plates) p.plates = {};
        if (!p.ants) p.ants = [];
        if (!p.log) p.log = [];
        return p;
    }
    function save(charId, fn) {
        const cs = getChars(), cc = cs.find((x) => x.id === charId);
        if (!cc) return null; const r = fn(cc); saveChars(cs); return r;
    }
    function plateOf(p, room) {
        if (!p.plates[room]) p.plates[room] = { entries: [], version: 0, updatedAt: 0, sig: 0 };
        const pl = p.plates[room];
        if (!pl.entries) pl.entries = [];
        return pl;
    }
    function pushLog(p, o) { p.log.unshift(Object.assign({ ts: Date.now() }, o)); p.log = p.log.slice(0, 6); }

    // ================= 有效重要性（艾宾浩斯 + 下限） =================
    function effImp(n, now) {
        const r = ROOM_CFG[fixRoom(n.room)];
        const imp = n.importance || 1;
        if (r.decay == null) return imp;
        const h = Math.max(0, (now - (n.ts || now)) / HOUR);
        if (h <= 0) return imp;
        return Math.max(imp * Math.pow(r.decay, h), imp * r.floor);
    }

    // ================= 巩固：晋升 / 淘汰 =================
    function shouldPromote(n, now) {
        if (n.room !== 'living_room') return false;
        if ((n.importance || 0) >= 8) return true;
        if ((n.importance || 0) >= 6 && (now - (n.ts || now)) / HOUR >= 24) return true;
        return (n.accessCount || 0) >= 3;
    }
    function consolidate(p) {
        const now = Date.now();
        let promoted = 0, evicted = 0;
        p.nodes.forEach((n) => { if (!n.archived && !n.isBoxSummary && shouldPromote(n, now)) { n.room = 'bedroom'; n.promotedAt = now; promoted++; } });
        const lr = p.nodes.filter((n) => !n.archived && !n.isBoxSummary && n.room === 'living_room');
        if (ROOM_CFG.living_room.cap && lr.length > ROOM_CFG.living_room.cap) {
            lr.sort((a, b) => effImp(a, now) - effImp(b, now));
            const drop = lr.slice(0, lr.length - ROOM_CFG.living_room.cap);
            drop.forEach((n) => { n.room = 'attic'; n.evictedAt = now; evicted++; });
        }
        return { promoted, evicted };
    }

    // ================= 约定 / 期盼 =================
    function processAnts(p) {
        const now = Date.now();
        let anchored = 0;
        p.ants.forEach((a) => {
            if (a.status === 'active' && !a.dueAt && now - a.createdAt >= 7 * DAY) { a.status = 'anchor'; a.anchoredAt = now; anchored++; }
        });
        return anchored;
    }
    function addAnt(p, text, dueAt) {
        const t = clip(text, 120); if (!t) return;
        if (p.ants.some((a) => a.status === 'active' && jac(grams(a.text), grams(t)) >= 0.6)) return;
        p.ants.push({ id: 'a' + (p.seq = (p.seq || 0) + 1), text: t, status: 'active', createdAt: Date.now(), dueAt: dueAt || 0, anchoredAt: 0, resolvedAt: 0 });
        p.ants = p.ants.slice(-40);
    }

    // ================= 记忆节点读写 =================
    function addNode(p, o) {
        p.seq = (p.seq || 0) + 1;
        const node = {
            id: 'p' + p.seq,
            content: clip(o.content, o.isBoxSummary ? 2400 : 420),
            room: fixRoom(o.room),
            tags: Array.isArray(o.tags) ? o.tags.slice(0, o.isBoxSummary ? 12 : 5).map((x) => clip(x, 16)).filter(Boolean) : [],
            importance: Math.max(1, Math.min(10, parseInt(o.importance, 10) || 5)),
            mood: MOODS.indexOf(o.mood) >= 0 ? o.mood : 'neutral',
            vec: null,
            ts: o.ts || Date.now(),
            accessCount: 0, lastAccess: 0,
            sc: o.sc || 'both',
            src: o.src || 'chat'
        };
        if (o.pinDays > 0) node.pinnedUntil = Date.now() + Math.min(60, o.pinDays) * DAY;
        if (o.dueAt) node.dueAt = o.dueAt;
        if (o.isBoxSummary) node.isBoxSummary = true;
        p.nodes.push(node);
        const x = ensureIndex(p); indexAdd(x, p, node);
        x.recent = [node.id].concat(x.recent.filter((id) => id !== node.id)).slice(0, 30);
        if (!node.isBoxSummary) attachBox(p, node);
        return node;
    }
    function findDup(p, content) {
        const x = ensureIndex(p), exact = x.exact.get(norm(content)); if (exact) return exact;
        const g = grams(content), candidates = relatedIds(x, content, 240);
        let best = null, bs = 0.62;
        candidates.forEach((id) => {
            const n = x.nodeMap.get(id); if (!n || n.isBoxSummary) return;
            const s = jac(grams(n.content), g); if (s >= bs) { best = n; bs = s; }
        });
        return best;
    }
    function newBox(p, name, tags, predecessor) {
        const now = Date.now();
        const b = { id: 'eb' + (++p.boxSeq), name: clip(name || '一段共同经历', 24), tags: (tags || []).slice(0, 10), summaryNodeId: null,
            liveMemoryIds: [], archivedMemoryIds: [], compressionCount: 0, createdAt: now, updatedAt: now, lastCompressedAt: 0,
            sealed: false, predecessorBoxId: predecessor || '' };
        p.boxes.push(b); return b;
    }
    function sealIfFull(p, b) {
        if (b.liveMemoryIds.length + b.archivedMemoryIds.length >= BOX_EVENT_CAP) { b.sealed = true; b.sealedAt = b.sealedAt || Date.now(); }
        b.updatedAt = Date.now();
    }
    function attachBox(p, node) {
        if (!p.boxes || node.eventBoxId || node.isBoxSummary) return;
        const x = ensureIndex(p), g = grams(node.content), ntags = new Set((node.tags || []).map((t) => String(t).toLowerCase()));
        let best = null, bs = 0;
        relatedIds(x, node.content + ' ' + (node.tags || []).join(' '), 260).forEach((id) => {
            const n = x.nodeMap.get(id); if (!n || n.id === node.id || n.archived) return;
            const shared = (n.tags || []).filter((t) => ntags.has(String(t).toLowerCase()));
            const score = jac(g, grams(n.content)) + (shared.length ? 0.2 : 0);
            if (score > bs) { best = { n: n, shared: shared }; bs = score; }
        });
        if (!best || bs < (best.shared.length ? 0.24 : 0.32)) return;
        let b = best.n.eventBoxId ? boxOf(p, best.n.eventBoxId) : null;
        if (b && (b.sealed || b.liveMemoryIds.length >= BOX_LIVE_CAP)) {
            const nb = newBox(p, b.name, b.tags, b.id); b = nb;
        } else if (!b) {
            b = newBox(p, best.shared[0] || clip(best.n.tags[0] || node.tags[0] || '一段共同经历', 16), best.shared.length ? best.shared : (node.tags || []).concat(best.n.tags || []));
            if (!best.n.isBoxSummary) { best.n.eventBoxId = b.id; b.liveMemoryIds.push(best.n.id); }
        }
        if (b.liveMemoryIds.indexOf(node.id) < 0) b.liveMemoryIds.push(node.id);
        node.eventBoxId = b.id; sealIfFull(p, b); indexBoxMeta(x, p, b);
    }
    // 旧版记忆不丢：每次只把少量“同房间且有共同标签”的旧节点归入盒子。
    // 没把握的不硬分组；后续新记忆仍会通过相似度自动关联。
    function migrateLegacy(p, maxBoxes) {
        let made = 0;
        const groups = new Map();
        p.nodes.filter((n) => !n.eventBoxId && !n.archived && !n.isBoxSummary).sort((a, b) => (a.ts || 0) - (b.ts || 0)).forEach((n) => {
            const tag = (n.tags || []).find((t) => String(t).trim().length >= 2); if (!tag) return;
            const k = fixRoom(n.room) + '|' + String(tag).toLowerCase(), a = groups.get(k) || [];
            if (a.length < BOX_LIVE_COMPRESS) a.push(n); groups.set(k, a);
        });
        for (const a of groups.values()) {
            if (a.length < BOX_LIVE_COMPRESS) continue;
            const b = newBox(p, a[0].tags[0] + '相关的回忆', a[0].tags);
            a.forEach((n) => { n.eventBoxId = b.id; b.liveMemoryIds.push(n.id); });
            sealIfFull(p, b); if (++made >= (maxBoxes || 2)) break;
        }
        return made;
    }

    // ================= 铭牌：提示词 / 合并 / 更新 =================
    function platePrompt(c, p, material) {
        const name = c.name || 'TA';
        let s = '你是' + name + '的「房间铭牌」整理官。铭牌是' + name + '脑子里长期沉淀下来的认知，会一直带在意识里。只输出 JSON 数组。\n\n';
        s += '【现有铭牌】标签 = 前缀+序号；要延续/修改某条时，把它的标签原样写进 basedOn。\n';
        PLATE_ROOMS.forEach((room) => {
            const pl = plateOf(p, room);
            s += '【' + PLATE_TITLE[room] + '】\n';
            if (!pl.entries.length) s += '（空）\n';
            else pl.entries.forEach((e, i) => { s += PLATE_PREFIX[room] + i + '：' + e.text + (e.tag ? '（' + e.tag + '）' : '') + '\n'; });
        });
        s += '\n【新材料】最近的记忆（按房间分）\n';
        PLATE_ROOMS.forEach((room) => {
            const lines = material[room] || [];
            if (!lines.length) return;
            s += '[' + PLATE_TITLE[room] + ']\n' + lines.map((x) => '- ' + x).join('\n') + '\n';
        });
        s += '\n【整理规则】\n'
            + '1. 铭牌写的是"长期稳定的认知"，不是一次性事件。比如「TA 在杭州做设计，常加班到很晚」可以，'
            + '「昨天 TA 吃了火锅」不行。\n'
            + '2. 每条 ≤' + PLATE_TARGET + ' 字，尽量一句话说完。同类的合并成一条，过时或矛盾的删掉。\n'
            + '3. 条数上限：\n'
            + PLATE_ROOMS.map((r) => '   - ' + PLATE_TITLE[r] + '（' + r + '）最多 ' + PLATE_CAP[r] + ' 条').join('\n') + '\n'
            + '4. 每条给一个 2-4 字的 tag（家庭/居住/重要他人/工作/雷区/习惯/性格/健康/目标…）。\n'
            + '5. 「我们之间」只写关系的质地和具体的相处方式（TA 会在我加班时留一盏灯），'
            + '绝对不许给关系下定义（不能说"我们是恋人/情侣/朋友/家人"）——关系是感受出来的，不是命名的。\n'
            + '6. 输出必须是**每个房间整理后的完整列表**，不是增量。没变化的条目原样输出并写上 basedOn。\n\n'
            + '只输出 JSON 数组，每条形如：{"room":"user_room","text":"...","basedOn":"U0","tag":"工作"}。'
            + 'basedOn 只在延续旧条目时写；全新条目不要写。';
        return s;
    }

    function mergePlate(room, existing, items, now) {
        const prefix = PLATE_PREFIX[room];
        const byLabel = {};
        existing.forEach((e, i) => { byLabel[prefix + i] = e; });
        const used = {}, out = [];
        (items || []).forEach((it) => {
            let text = String(it && it.text || '').replace(/\s+/g, ' ').trim();
            if (!text) return;
            if (text.length > PLATE_HARD) text = text.slice(0, PLATE_HARD);
            if (room === 'bedroom' && BEDROOM_LABEL_RE.test(text)) return;
            const tag = String(it.tag || '').replace(/\s+/g, '').slice(0, 6) || '';
            const base = it.basedOn ? byLabel[String(it.basedOn).trim().toUpperCase()] : null;
            if (base && !used[base.id]) {
                used[base.id] = 1;
                out.push({ id: base.id, text: text, tag: tag || base.tag || '', firstLearnedAt: base.firstLearnedAt, updatedAt: base.text !== text ? now : base.updatedAt, sourceCount: (base.sourceCount || 1) + 1 });
            } else {
                const same = existing.find((e) => e.text === text && !used[e.id]);
                if (same) { used[same.id] = 1; out.push({ id: same.id, text: text, tag: tag || same.tag || '', firstLearnedAt: same.firstLearnedAt, updatedAt: same.updatedAt, sourceCount: (same.sourceCount || 1) + 1 }); }
                else out.push({ id: 'pe_' + now + '_' + Math.random().toString(36).slice(2, 7), text: text, tag: tag, firstLearnedAt: now, updatedAt: now, sourceCount: 1 });
            }
        });
        return out.slice(0, PLATE_CAP[room]);
    }

    async function updatePlates(charId, force) {
        const c = getChar(charId); if (!c) return 0;
        const p = palaceOf(c), now = Date.now();
        const material = {}, work = [];
        PLATE_ROOMS.forEach((room) => {
            const pl = plateOf(p, room);
            const all = p.nodes.filter((n) => !n.archived && !n.isBoxSummary && n.room === room);
            const fresh = all.filter((n) => (n.ts || 0) > (pl.updatedAt || 0)).sort((a, b) => (b.importance || 0) - (a.importance || 0)).slice(0, 30);
            material[room] = fresh.map((n) => clip(n.content, 70));
            if (force || fresh.length >= 2 || (all.length >= 3 && !pl.entries.length)) work.push(room);
        });
        if (!work.length) return 0;
        let items = null;
        try {
            const out = await chatCompletion([
                { role: 'system', content: '你是记忆铭牌整理助手，只输出 JSON 数组。' },
                { role: 'user', content: platePrompt(c, p, material) }
            ], 0.3);
            const arr = parseJSONLoose(out);
            if (Array.isArray(arr)) items = arr;
        } catch (e) {}

        save(charId, (cc) => {
            const pp = palaceOf(cc);
            work.forEach((room) => {
                const pl = plateOf(pp, room);
                let list = null;
                if (items) {
                    const mine = items.filter((x) => x && (x.room === room || x.room === PLATE_TITLE[room]));
                    if (mine.length) list = mergePlate(room, pl.entries, mine, now);
                }
                if (!list) {
                    // 兜底：LLM 没给出这个房间，就机械并入新条目，避免候选静默蒸发
                    const all = pp.nodes.filter((n) => !n.archived && !n.isBoxSummary && n.room === room && (n.ts || 0) > (pl.updatedAt || 0))
                        .sort((a, b) => (b.importance || 0) - (a.importance || 0)).slice(0, 3);
                    const cand = all.map((n) => ({ text: clip(n.content, PLATE_TARGET), tag: (n.tags || [])[0] || '' }));
                    list = mergePlate(room, pl.entries, cand, now);
                }
                pl.entries = list;
                pl.version = (pl.version || 0) + 1;
                pl.updatedAt = now;
            });
            pushLog(pp, { what: '铭牌', rooms: work.slice() });
        });
        return work.length;
    }

    // ================= 检索（混合） =================
    const MP = { q: '', qvec: null };
    async function cacheQuery(text) {
        MP.qvec = null;
        const t = String(text || '').slice(0, 2000); if (!t) return;
        if (embedReady()) { try { MP.qvec = await embed(t); } catch (e) { MP.qvec = null; } }
    }
    function familiarity(n) {
        const x = Math.max(0, (n.accessCount || 0) - 1);
        return x === 0 ? 0 : Math.min(1, Math.pow(x, 0.3) / 4);
    }
    function recall(c, query, scene) {
        const p = palaceOf(c), L = p.nodes;
        if (!L.length) return [];
        const cfg = palaceCfg(), now = Date.now(), qvec = MP.qvec, x = ensureIndex(p);
        const ind = c.memSync === false && scene, sc = scene === 'offline' ? 'off' : 'on';
        const vis = (n) => !ind || !n.sc || n.sc === 'both' || n.sc === sc;
        const candidates = relatedIds(x, query, 650);
        vectorIds(x, qvec).forEach((id) => candidates.add(id));
        x.recent.forEach((id) => candidates.add(id)); x.important.forEach((id) => candidates.add(id));

        // 先通过盒名/标签/摘要及盒内文本选盒，再只展开前三盒。
        // 归档细节默认不直接参与召回；只有查询明确命中时，每盒补一条最相关的细节。
        const routed = routeBoxes(x, p, query), selected = new Set(routed.filter((r) => r.score >= 0.08).map((r) => r.b.id));
        routed.forEach((r) => {
            if (!selected.has(r.b.id)) return;
            if (r.b.summaryNodeId) candidates.add(r.b.summaryNodeId);
            r.b.liveMemoryIds.forEach((id) => candidates.add(id));
        });
        const bm = lexicalScores(x, candidates, query);
        routed.forEach((r) => {
            if (!selected.has(r.b.id)) return;
            const ids = new Set(r.b.archivedMemoryIds || []), scores = lexicalScores(x, ids, query);
            let best = null, bs = 0;
            ids.forEach((id) => { const s = scores[id] || 0; if (s > bs) { best = id; bs = s; } });
            if (best) { candidates.add(best); bm[best] = bs; }
        });
        let bmMax = 0; Object.keys(bm).forEach((k) => { if (bm[k] > bmMax) bmMax = bm[k]; });
        const qLower = String(query || '').toLowerCase();
        const qTags = new Set((query.match(/[\u4e00-\u9fa5A-Za-z0-9]{2,8}/g) || []).map((t) => t.toLowerCase()));
        const scored = [];
        candidates.forEach((id) => {
            const n = x.nodeMap.get(id); if (!n || !vis(n)) return;
            if (n.archived && (!selected.has(n.eventBoxId) || !(bm[id] > 0))) return;
            const r = ROOM_CFG[fixRoom(n.room)];
            let vsim = 0; if (n.vec && qvec) vsim = cosine(n.vec, qvec);
            const b = bmMax > 0 ? (bm[n.id] || 0) / bmMax : 0;
            let hybrid = n.vec && qvec ? (0.85 * vsim + 0.15 * b) : b;
            if ((n.tags || []).some((t) => { const k = String(t).toLowerCase(); return k.length >= 2 && (qTags.has(k) || qLower.indexOf(k) >= 0); })) hybrid += 0.18;
            if (n.isBoxSummary && selected.has(n.eventBoxId)) hybrid += 0.08;
            const pin = n.pinnedUntil && n.pinnedUntil > now ? 1 : 0;
            const strong = (n.importance || 0) >= 8 || pin || (n.isBoxSummary && selected.has(n.eventBoxId));
            if (!strong) {
                if (n.vec && qvec) { if (vsim < cfg.threshold && b < 0.16) return; }
                else if (b < 0.12) return;
            }
            const ageH = Math.max(0, (now - (n.lastAccess || n.ts || now)) / HOUR);
            const recency = Math.pow(0.999, ageH), imp = effImp(n, now) / 10;
            let [simW, recW, impW] = r.w;
            if (recW > 0 && recency < 0.1) { const re = recW / 2; simW += re; impW += re; recW = 0; }
            const score = simW * hybrid + recW * recency + impW * imp;
            scored.push({ n: n, score: score + 0.05 * familiarity(n) + (pin ? 0.5 : 0) });
        });
        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, cfg.topK).map((z) => {
            z.n.accessCount = (z.n.accessCount || 0) + 1; z.n.lastAccess = now; return z.n;
        });
    }

    // ================= 注入 =================
    function ageLabel(ts) {
        if (!ts) return '';
        const now = Date.now(), m = Math.round((now - ts) / 60000);
        if (m < 2) return '刚刚'; if (m < 60) return m + '分钟前';
        const dd = Math.round((now - ts) / DAY);
        if (dd === 0) return '今天'; if (dd === 1) return '昨天'; if (dd < 7) return dd + '天前';
        if (dd < 30) return Math.round(dd / 7) + '周前'; if (dd < 365) return Math.round(dd / 30) + '个月前';
        return Math.round(dd / 365) + '年前';
    }
    function dueLabel(dueAt) {
        const d = Math.round((dueAt - Date.now()) / DAY);
        if (d === 0) return '就是今天';
        if (d === 1) return '明天'; if (d === 2) return '后天';
        if (d > 0) return '还有 ' + d + ' 天'; return '已经过了 ' + Math.abs(d) + ' 天';
    }
    function plateBlock(c) {
        const p = palaceOf(c), now = Date.now();
        let out = '', used = 0;
        PLATE_ROOMS.forEach((room) => {
            const pl = plateOf(p, room);
            if (!pl.entries.length) return;
            const lines = pl.entries.map((e) => e.text).join('；');
            if (used + lines.length > 900) return;
            used += lines.length;
            out += '\n· ' + PLATE_TITLE[room] + '：' + lines;
        });
        if (!out) return '';
        return '\n\n【记忆宫殿·铭牌】这些是你长期认定、几乎不会变的事（优先级高于零散回忆，别自相矛盾）：' + out
            + (now ? '' : '');
    }
    function antBlock(c) {
        const p = palaceOf(c), now = Date.now();
        const live = p.ants.filter((a) => a.status === 'active' && a.dueAt && Math.abs(a.dueAt - now) < 21 * DAY)
            .sort((a, b) => a.dueAt - b.dueAt).slice(0, 4);
        if (!live.length) return '';
        return '\n\n【记忆宫殿·记着的日子】你们约好/ TA 提过的事，别忘了：\n'
            + live.map((a) => '- ' + a.text + '（' + dueLabel(a.dueAt) + '，' + new Date(a.dueAt).getMonth() + 1 + '月' + new Date(a.dueAt).getDate() + '日）').join('\n')
            + '\n（到日子了可以主动提，但别像闹钟一样机械）';
    }
    function fmtNode(n) {
        const r = ROOM_CFG[fixRoom(n.room)];
        const bits = [];
        if (n.ts) bits.push(ageLabel(n.ts));
        if (n.importance) bits.push('重要性' + n.importance);
        if (n.mood && n.mood !== 'neutral') bits.push(n.mood);
        return '[' + (n.isBoxSummary ? '整合回忆' : n.archived ? '事件细节' : r.label) + (bits.length ? ' · ' + bits.join(' · ') : '') + '] ' + n.content;
    }
    function palaceBlock(c, scene, q) {
        if (!on() || !c) return '';
        const query = (q || '') + ' ' + ((c.chatHistory || []).slice(-3).map((m) => String(m.content || '')).join(' '));
        let out = '';
        try { out += plateBlock(c); } catch (e) {}
        try { out += antBlock(c); } catch (e) {}
        try {
            const hits = recall(c, query.slice(0, 900), scene);
            if (hits.length) {
                let text = '', used = 0;
                for (const n of hits) { const s = fmtNode(n); if (used + s.length > 1700) break; used += s.length; text += (text ? '\n' : '') + s; }
                if (text) out += '\n\n【记忆宫殿·想起来的片段】和现在聊的有关，按相关度排好。像真人回忆那样自然带出来，别逐条复述、别说「我记得」，没提到的细节别编。\n' + text;
            }
        } catch (e) {}
        return out;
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
            + '   - living_room：纯日常琐事（天气、吃啥、随口吐槽）\n'
            + '   - bedroom：我和 TA 之间的亲密情感、深层羁绊、感动时刻\n'
            + '   - study：工作、学习、技能、职业\n'
            + '   - user_room：关于 TA 的一切个人信息、习惯、喜好、性格，以及 TA 的家人朋友同事相关的人际事件\n'
            + '   - self_room：我自身的成长、认同变化\n'
            + '   - attic：未解决的矛盾、困惑、受到的伤害\n'
            + '   - windowsill：我的期盼、我们的目标、对未来的憧憬\n'
            + '4. 情绪 mood 选一个：' + MOODS.join('/') + '\n'
            + '5. tags：2-5 个关键词（人名、地点、爱好、职业都可以）\n'
            + '6. date：该事件实际发生的日期 YYYY-MM-DD（看每条消息前的时间戳），跨日要分别标。\n'
            + '7. pinDays（可选）：有时效性、近期要持续记住的信息（「TA 这周出差」），填 1-30；长期事实不填。\n'
            + '8. promise（可选）：这轮里明确约定了将来要做的事（「下周去看展」「明天给你打电话」），写 {"text":"约定内容","due":"YYYY-MM-DD"}。没约定就不写。\n'
            + '9. 一个话题通常提取 1-5 条，不要把每句话都变记忆；寒暄闲聊不记。\n\n'
            + '新内容（每行前是发生时间）：\n' + lines.join('\n') + '\n\n'
            + '只输出 JSON 数组，每条：{"content":"第一人称叙事","room":"living_room|bedroom|study|user_room|self_room|attic|windowsill","importance":1-10,"mood":"happy","tags":["关键词"],"date":"YYYY-MM-DD","pinDays":可选数字,"promise":可选对象}。没有就输出 []。';
    }
    async function runExtract(c, lines, label) {
        try {
            const out = await chatCompletion([
                { role: 'system', content: '你是对话记忆整理助手，只输出 JSON。' },
                { role: 'user', content: extractionPrompt(c, lines, label) }
            ], 0.3);
            const arr = parseJSONLoose(out);
            return Array.isArray(arr) ? arr : null;
        } catch (e) { return null; }
    }

    // ================= 事件盒：渐进归组 + 可重入压缩 =================
    const boxBusy = {};
    function boxPrompt(c, b, oldSummary, live) {
        const lines = live.slice().sort((a, z) => (a.ts || 0) - (z.ts || 0)).map((n) => {
            const d = new Date(n.ts || Date.now());
            return '[' + d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + '｜重要性' + (n.importance || 5) + '] ' + n.content;
        }).join('\n');
        return '请把下面这些属于同一事件的零散记忆，整合成' + (c.name || '角色') + '第一人称「我」的连贯回忆。用户称为「TA」。\n'
            + '保留具体人物、地点、动作、时间、转折与感受；去掉重复感慨。关键名词尽量保留，方便以后搜索。目标 350-750 字，信息少时可以更短，不要硬凑。\n'
            + '同时给事件起一个 5-16 字的名字，并给 3-8 个具体标签。只输出 JSON：{"name":"事件名","content":"连贯回忆","tags":["标签"],"room":"' + ROOMS.join('|') + '","importance":1到10,"mood":"' + MOODS.join('|') + '"}\n\n'
            + '【事件】' + (b.name || '未命名') + '\n'
            + (oldSummary ? '【此前已经整合的回忆】\n' + oldSummary + '\n\n【后来新增】\n' : '【零散记忆】\n') + lines;
    }
    async function compressBoxes(charId, force, max) {
        if (!on() || !API_KEY || boxBusy[charId]) return 0;
        const first = getChar(charId); if (!first) return 0;
        boxBusy[charId] = 1; let done = 0;
        try {
            let candidates = palaceOf(first).boxes.filter((b) => b.liveMemoryIds.length >= (force ? 1 : BOX_LIVE_COMPRESS));
            if (!candidates.length) {
                save(charId, (cc) => migrateLegacy(palaceOf(cc), force ? 4 : 2));
                const c = getChar(charId); candidates = c ? palaceOf(c).boxes.filter((b) => b.liveMemoryIds.length >= (force ? 1 : BOX_LIVE_COMPRESS)) : [];
            }
            candidates.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
            for (const target of candidates.slice(0, max || 1)) {
                const c = getChar(charId); if (!c) break;
                const p = palaceOf(c), b = boxOf(p, target.id); if (!b) continue;
                const live = b.liveMemoryIds.map((id) => p.nodes.find((n) => n.id === id)).filter((n) => n && !n.archived);
                if (!live.length) continue;
                const old = b.summaryNodeId ? p.nodes.find((n) => n.id === b.summaryNodeId) : null;
                const signature = b.liveMemoryIds.slice().sort().join(',') + '|' + (b.compressionCount || 0);
                let result = null;
                try {
                    const out = await chatCompletion([
                        { role: 'system', content: '你是长期记忆编辑，只输出合法 JSON，不输出解释。' },
                        { role: 'user', content: boxPrompt(c, b, old && old.content, live) }
                    ], 0.35);
                    const o = parseJSONLoose(out); if (o && String(o.content || '').trim()) result = o;
                } catch (e) {}
                if (!result) continue; // 失败时活节点原样保留，下一次可以安全重试
                let summaryId = null, applied = false;
                save(charId, (cc) => {
                    const pp = palaceOf(cc), bb = boxOf(pp, target.id); if (!bb) return;
                    const nowSig = bb.liveMemoryIds.slice().sort().join(',') + '|' + (bb.compressionCount || 0);
                    if (nowSig !== signature) return; // 压缩期间来了新记忆，不覆盖新状态
                    const now = Date.now();
                    let sn = bb.summaryNodeId ? pp.nodes.find((n) => n.id === bb.summaryNodeId) : null;
                    if (!sn) {
                        sn = addNode(pp, { content: result.content, room: result.room || live[0].room, tags: result.tags, importance: result.importance || 7,
                            mood: result.mood, ts: now, src: 'event_box', isBoxSummary: true });
                        bb.summaryNodeId = sn.id; sn.eventBoxId = bb.id;
                    } else {
                        sn.content = String(result.content).trim(); sn.tags = Array.isArray(result.tags) ? result.tags.slice(0, 12).map((t) => clip(t, 16)) : sn.tags;
                        sn.room = fixRoom(result.room || sn.room); sn.importance = Math.max(1, Math.min(10, parseInt(result.importance, 10) || sn.importance || 7));
                        sn.mood = MOODS.indexOf(result.mood) >= 0 ? result.mood : sn.mood; sn.ts = now; sn.vec = null; sn.archived = false; sn.isBoxSummary = true;
                        IDX.delete(pp);
                    }
                    bb.name = clip(result.name || bb.name, 24); bb.tags = (Array.isArray(result.tags) ? result.tags : bb.tags).slice(0, 10);
                    bb.liveMemoryIds.forEach((id) => {
                        const n = pp.nodes.find((z) => z.id === id); if (!n) return;
                        n.archived = true; n.archivedAt = now;
                        if (bb.archivedMemoryIds.indexOf(id) < 0) bb.archivedMemoryIds.push(id);
                    });
                    bb.liveMemoryIds = []; bb.compressionCount = (bb.compressionCount || 0) + 1; bb.lastCompressedAt = now; bb.updatedAt = now;
                    sealIfFull(pp, bb); summaryId = sn.id; applied = true;
                    pushLog(pp, { what: '事件盒', box: bb.name, compressed: live.length, sealed: bb.sealed });
                });
                if (!applied) continue;
                done++;
                if (embedReady() && summaryId) {
                    const sn = palaceOf(getChar(charId)).nodes.find((n) => n.id === summaryId);
                    const v = sn ? await embed(sn.content) : null;
                    if (v) save(charId, (cc) => { const n = palaceOf(cc).nodes.find((z) => z.id === summaryId); if (n) n.vec = v; });
                }
            }
        } finally { boxBusy[charId] = 0; }
        try { paintPalace(); } catch (e) {}
        return done;
    }

    // ================= 全局归档：AI 自动总结存量记忆并归位 =================
    // 针对 5000+ 条存量记忆：分批扫描未归档节点，校正房间/标签/重要性，合并重复，
    // 归档动作记录在 p.sweep（断点），每轮处理一批，可手动触发也会在 tick 里自动续扫。
    const SWEEP_BATCH = 40;
    function sweepPrompt(c, items) {
        const name = c.name || 'TA';
        return '你是' + name + '的记忆宫殿归档官，只输出 JSON 数组。\n'
            + '下面是' + name + '已有的部分记忆条目（编号 id 是条目标识）。请逐条检查并归位：\n'
            + '1. room 校正，七选一：living_room 纯日常琐事 / bedroom 我和 TA 的亲密情感羁绊 / study 工作学习技能 / user_room 关于 TA 的个人信息习惯人际 / self_room 我自身的成长认同 / attic 未解决的矛盾困惑伤害 / windowsill 期盼目标约定。\n'
            + '2. importance 重估（1-10）：纯寒暄 1-3，日常事实 4-5，有感受 6-7，重大转折 8-10。\n'
            + '3. tags 修整：2-5 个具体关键词（人名/地点/爱好/事项），去掉空泛标签。\n'
            + '4. 发现内容高度重复（同一件事换说法）的条目，保留信息最全的一条，其余的 id 放进 dedup 数组由系统删除。\n'
            + '5. 不确定时保持原值，不要瞎改。只输出 JSON 数组，每条：{"id":"原id","room":"...","importance":1-10,"tags":["..."],"dedup":["要删的重复条目id"]}。没有要输出的就 []。\n\n'
            + '记忆条目：\n' + items.map((n) => '#' + n.id + ' [' + n.room + '·' + (n.importance || 5) + '] ' + n.content.slice(0, 150)).join('\n');
    }
    let sweepBusy = {};
    async function sweepAll(charId, force, maxBatches) {
        if (!on() || !API_KEY || sweepBusy[charId]) return 0;
        const first = getChar(charId); if (!first) return 0;
        sweepBusy[charId] = 1;
        let touched = 0;
        try {
            for (let bi = 0; bi < (maxBatches || 1); bi++) {
                const c = getChar(charId); if (!c) break;
                const p = palaceOf(c);
                const live = p.nodes.filter((n) => !n.archived && !n.isBoxSummary);
                const up = Math.min(p.sweep && p.sweep.upTo || 0, live.length);
                // 游标已到尾：从头再扫一遍（记忆是动态的），没有待扫就停
                if (up >= live.length) {
                    if (live.length && force) { save(charId, (cc) => { const pp = palaceOf(cc); pp.sweep = { upTo: 0, ts: Date.now() }; }); continue; }
                    break;
                }
                const batch = live.slice(up, up + SWEEP_BATCH);
                if (!batch.length) break;
                let arr = null;
                try {
                    const out = await chatCompletion([
                        { role: 'system', content: '你是记忆归档助手，只输出 JSON。' },
                        { role: 'user', content: sweepPrompt(c, batch) }
                    ], 0.2);
                    arr = parseJSONLoose(out);
                } catch (e) { arr = null; }
                if (!Array.isArray(arr)) { // 失败也推进游标，避免卡死在同一批
                    save(charId, (cc) => { const pp = palaceOf(cc); pp.sweep = { upTo: up + batch.length, ts: Date.now() }; });
                    continue;
                }
                const byId = {}; arr.forEach((x) => { if (x && x.id != null) byId[String(x.id)] = x; });
                const kill = new Set();
                arr.forEach((x) => { if (x && Array.isArray(x.dedup)) x.dedup.forEach((d) => { if (String(d) !== String(x.id)) kill.add(String(d)); }); });
                let changed = 0;
                save(charId, (cc) => {
                    const pp = palaceOf(cc);
                    pp.nodes.forEach((n) => {
                        const o = byId[n.id]; if (!o) return;
                        const nr = o.room ? fixRoom(o.room) : n.room, ni = Math.max(1, Math.min(10, parseInt(o.importance, 10) || n.importance || 5));
                        const nt = Array.isArray(o.tags) && o.tags.length ? o.tags.slice(0, 5).map((t) => clip(t, 16)) : n.tags;
                        if (nr !== n.room || ni !== n.importance || JSON.stringify(nt) !== JSON.stringify(n.tags)) { n.room = nr; n.importance = ni; n.tags = nt; changed++; }
                    });
                    if (kill.size) {
                        pp.nodes = pp.nodes.filter((n) => { if (kill.has(n.id)) { changed++; return false; } return true; });
                        pp.boxes.forEach((b) => { b.liveMemoryIds = b.liveMemoryIds.filter((id) => !kill.has(id)); b.archivedMemoryIds = b.archivedMemoryIds.filter((id) => !kill.has(id)); b.summaryNodeId = kill.has(b.summaryNodeId) ? null : b.summaryNodeId; });
                    }
                    pp.sweep = { upTo: up + batch.length, ts: Date.now() };
                    if (changed) pushLog(pp, { what: '全局归档', batch: batch.length, fixed: changed, dedup: kill.size });
                });
                touched += changed;
                // 归档改动过的节点重新向量化
                if (embedReady()) {
                    const cc = getChar(charId); if (!cc) break;
                    const stale = palaceOf(cc).nodes.filter((n) => !n.archived && (!n.vec || byId[n.id])).slice(-12);
                    for (const n of stale) { const v = await embed(n.content); if (v) save(charId, (cx) => { const px = palaceOf(cx); const tn = px.nodes.find((z) => z.id === n.id); if (tn) tn.vec = v; }); }
                }
            }
        } finally { sweepBusy[charId] = 0; }
        try { paintPalace(); } catch (e) {}
        return touched;
    }

    // ================= 消化流水线 =================
    const busy = {}, failAt = {};
    const EVERY_N = () => { try { return Math.max(8, (window.XFloor ? XFloor.every() : 4) * 4); } catch (e) { return 16; } };

    async function digest(charId, force) {
        if (!on() || !API_KEY || busy[charId]) return 0;
        if (!force && Date.now() - (failAt[charId] || 0) < 5 * 60000) return 0;
        if (!getChar(charId)) return 0;
        busy[charId] = 1; let added = 0;
        try {
            for (let round = 0; round < (force ? 3 : 1); round++) {
                const c = getChar(charId); if (!c) break;
                const H = c.chatHistory || [], p = palaceOf(c);
                let up = Math.min(p.upTo || 0, H.length);
                if (p.upTo === 0 && !p.nodes.length) up = Math.max(0, H.length - 60);
                const batch = []; let end = up;
                for (let i = up; i < H.length && batch.length < Math.max(40, EVERY_N()); i++) {
                    end = i + 1; const m = H[i];
                    if ((m.role === 'user' || m.role === 'assistant') && !m.recalled && !m.noMem) batch.push(m);
                }
                if (!batch.length || (!force && batch.length < EVERY_N())) break;

                const arr = await runExtract(c, batch.map((m) => lineOf(m, c.name)), '聊天记录');
                if (!arr) throw new Error('parse');

                save(charId, (cc) => {
                    const pp = palaceOf(cc);
                    arr.forEach((it) => {
                        const content = clip(it && it.content, 420);
                        if (!content || findDup(pp, content)) return;
                        let ts = Date.now();
                        if (it.date && /^\d{4}-\d{2}-\d{2}$/.test(String(it.date))) {
                            const dd = new Date(it.date + 'T00:00:00'); if (!isNaN(dd)) ts = dd.getTime();
                        }
                        addNode(pp, {
                            content: content, room: it.room, tags: it.tags,
                            importance: it.importance, mood: it.mood, ts: ts,
                            pinDays: it.pinDays, src: 'chat'
                        });
                        added++;
                        if (it.promise && it.promise.text) {
                            let due = 0;
                            if (it.promise.due && /^\d{4}-\d{2}-\d{2}$/.test(String(it.promise.due))) {
                                const d2 = new Date(it.promise.due + 'T09:00:00'); if (!isNaN(d2)) due = d2.getTime();
                            }
                            addAnt(pp, it.promise.text, due);
                        }
                    });
                    pp.upTo = end;
                    pp.ts = Date.now();
                    const con = consolidate(pp);
                    const anc = processAnts(pp);
                    pushLog(pp, { what: '消化', added: added, line: batch.length, promoted: con.promoted, evicted: con.evicted, anchored: anc });
                });

                // 新节点向量化（每次最多 20 条，剩下的下次或手动补）
                if (embedReady()) {
                    const cc = getChar(charId); if (!cc) break;
                    const p2n = palaceOf(cc);
                    const pend = p2n.nodes.filter((n) => !n.vec && !n.archived).slice(-20);
                    if (pend.length) {
                        const vs = [];
                        for (const n of pend) { const v = await embed(n.content); if (v) vs.push([n.id, v]); }
                        if (vs.length) save(charId, (cx) => { const px = palaceOf(cx); const m = {}; vs.forEach(([id, v]) => { m[id] = v; }); px.nodes.forEach((n) => { if (m[n.id]) n.vec = m[n.id]; }); });
                    }
                }
                if (end >= H.length) break;
            }
            try { await updatePlates(charId, false); } catch (e) {}
            try { await compressBoxes(charId, false, 1); } catch (e) {}
        } catch (e) { failAt[charId] = Date.now(); }
        busy[charId] = 0;
        try { paintPalace(); } catch (e) {}
        return added;
    }

    // 外部写入（小游戏 / 小应用 / 手动）：直接把一件事写进宫殿并异步向量化
    async function remember(charId, text, opt) {
        opt = opt || {};
        const content = clip(text, 420); if (!content) return null;
        if (!getChar(charId)) return null;
        let node = null;
        save(charId, (cc) => {
            const p = palaceOf(cc);
            const dup = findDup(p, content); if (dup) { node = dup; return; }
            node = addNode(p, {
                content: content, room: opt.room || 'bedroom', tags: opt.tags,
                importance: opt.importance || 6, mood: opt.mood || 'happy',
                ts: Date.now(), src: opt.src || 'game', sc: opt.sc
            });
            consolidate(p);
        });
        if (node && embedReady()) {
            const v = await embed(node.content);
            if (v) save(charId, (cc) => { const n = palaceOf(cc).nodes.find((x) => x.id === node.id); if (n) n.vec = v; });
        }
        try { paintPalace(); } catch (e) {}
        return node;
    }

    // ================= 批量导入：上传文件或粘贴大段文字，AI 自动分类 =================
    async function bulkImport(charId) {
        if (!API_KEY) { uiAlert('先在设置里配置 API Key，批量分类需要模型'); return; }
        const c = getChar(charId); if (!c) return;
        const pick = await uiChoose('批量导入记忆', [
            { label: '粘贴一段文字', v: 'paste' }, { label: '从文件导入（txt / md / json，可多选）', v: 'file', primary: true }]);
        if (!pick) return;
        let raw = '';
        if (pick === 'file') {
            const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.txt,.md,.json,text/plain'; inp.multiple = true;
            const files = await new Promise((res) => { inp.onchange = () => res(Array.from(inp.files || [])); inp.click(); setTimeout(() => res([]), 120000); });
            if (!files.length) return;
            const total = files.reduce((s, f) => s + f.size, 0);
            if (total > 5 * 1024 * 1024) { uiAlert('文件总大小超过 5MB，请分批导入'); return; }
            const parts = [];
            for (const f of files) parts.push('【文件：' + f.name + '】\n' + await f.text());
            raw = parts.join('\n\n');
        } else {
            raw = await uiPrompt('把要整理的内容粘贴进来（几千字也可以，我会自动分类）：', '', { multi: true, placeholder: '支持粘贴整段聊天记录、多行文本' });
            if (!raw) return;
        }
        raw = String(raw || '').trim(); if (!raw) return;
        // JSON 聊天记录（如导出的 [{role/user/assistant/name, content}...] 或 SillyTavern 风格）先摊平成 "说话人: 内容" 行
        if (raw.charAt(0) === '[' || raw.charAt(0) === '{') {
            try {
                const j = JSON.parse(raw);
                const flat = [];
                const walk = (arr) => arr.forEach((m) => {
                    if (!m) return;
                    if (Array.isArray(m)) return walk(m);
                    if (typeof m === 'string') return flat.push(m);
                    const who = m.name || m.role || m.sender || '';
                    const txt = m.content || m.text || m.message || m.mes || '';
                    if (txt) flat.push((who ? who + ': ' : '') + (typeof txt === 'string' ? txt : JSON.stringify(txt)));
                });
                walk(Array.isArray(j) ? j : [j]);
                if (flat.length > 2) raw = flat.join('\n');
            } catch (e) { /* 不是合法 JSON 就按纯文本走 */ }
        }
        const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        const toastMsg = notice ? null : null; // 进度走 uiAlert
        // 分批：每批最多 60 行 / 6000 字，让模型分类
        const batches = [];
        let cur = [], size = 0;
        for (const ln of lines) {
            cur.push(ln); size += ln.length;
            if (cur.length >= 60 || size >= 6000) { batches.push(cur.join('\n')); cur = []; size = 0; }
        }
        if (cur.length) batches.push(cur.join('\n'));
        let added = 0, skipped = 0;
        const SYS = '你是记忆整理助手。用户会给你一段关于某个人（第一人称"我"，TA 是用户的角色）的原始文字。请把其中值得长期记住的事实整理成结构化条目，输出 JSON 数组，每条：{"content":"一句第一人称或关于TA的事实，不超过120字","room":"living_room|bedroom|study|user_room|self_room 之一","tags":["标签1"],"importance":1到10}。房间含义：living_room=日常闲聊、bedroom=亲密情感/深层羁绊、study=TA的领域/爱好/专业、user_room=用户本人的信息习惯、self_room=TA的自我认同。只输出 JSON 数组，不要其他文字。没有值得记的内容就输出 []。';
        for (let i = 0; i < batches.length; i++) {
            try {
                const r = await apiFetch(API_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API_KEY },
                    body: JSON.stringify({ model: API_MODEL, messages: [{ role: 'system', content: SYS }, { role: 'user', content: '这是第 ' + (i + 1) + '/' + batches.length + ' 批内容：\n' + batches[i] }], temperature: 0.3 })
                });
                if (!r.ok) throw await apiFail(r, '记忆分类');
                const j = await apiJson(r);
                const txt = j.choices[0].message.content || '';
                uiAlert('正在导入记忆…第 ' + (i + 1) + '/' + batches.length + ' 批', 2500);
                let arr = null;
                try { arr = JSON.parse(txt); } catch (e) {
                    const m = txt.match(/\[[\s\S]*\]/); if (m) { try { arr = JSON.parse(m[0]); } catch (e2) {} }
                }
                if (!Array.isArray(arr)) { skipped += batches[i].split('\n').length; continue; }
                for (const item of arr) {
                    if (!item || !item.content) continue;
                    const node = await remember(charId, String(item.content), {
                        room: fixRoom(item.room), tags: Array.isArray(item.tags) ? item.tags : [],
                        importance: +item.importance || 5, src: 'import'
                    });
                    if (node) added++; else skipped++;
                }
            } catch (e) { skipped += batches[i].split('\n').length; }
        }
        uiAlert('导入完成：新增 ' + added + ' 条记忆' + (skipped ? '，跳过 ' + skipped + ' 行' : ''), 2600);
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
        hook('buildChatMessages', (old) => function (userMessage) {
            MP.q = String(userMessage || ''); let r;
            try { r = old.apply(this, arguments); } finally { MP.q = ''; MP.qvec = null; }
            return r;
        });
        hook('callPersona', (old) => function (charId, task) {
            MP.q = String(task || ''); try { return old.apply(this, arguments); } finally { MP.q = ''; MP.qvec = null; }
        });
        hook('maybeSummarize', (old) => function (charId) {
            try { setTimeout(() => digest(charId, false), 1500); } catch (e) {}
            return old.apply(this, arguments);
        });
        hook('onUserChatted', (old) => function (charId) {
            try { setTimeout(() => digest(charId, false), 6000); } catch (e) {}
            return old.apply(this, arguments);
        });
    }

    // ================= 自动流水线（省心的关键） =================
    let tickAt = 0, booted = false;
    async function tick() {
        if (!on() || !API_KEY || busy.__t) return;
        if (Date.now() - tickAt < 45000) return;
        tickAt = Date.now(); busy.__t = 1;
        try {
            const id = getActiveCharId(); if (!id) return;
            const c = getChar(id); if (!c) return;
            const p = palaceOf(c);
            const pending = (c.chatHistory || []).length - (p.upTo || 0);
            const didDigest = pending >= 6;
            if (didDigest) await digest(id, false);
            if (Date.now() - (p.consTs || 0) > 30 * 60000) {
                let dirty = false;
                save(id, (cc) => {
                    const pp = palaceOf(cc);
                    const con = consolidate(pp);
                    const anc = processAnts(pp);
                    pp.consTs = Date.now();
                    if (con.promoted || con.evicted || anc) { pushLog(pp, { what: '巩固', promoted: con.promoted, evicted: con.evicted, anchored: anc }); dirty = true; }
                });
                if (dirty) try { paintPalace(); } catch (e) {}
                try { await updatePlates(id, false); } catch (e) {}
                if (!didDigest) try { await compressBoxes(id, false, 1); } catch (e) {}
            }
            // 全局归档：每小时自动推进一批存量记忆的总结归位
            if (Date.now() - ((palaceOf(c).sweep && palaceOf(c).sweep.ts) || 0) > 60 * 60000) {
                try { await sweepAll(id, false, 2); } catch (e) {}
            }
        } catch (e) {} finally { busy.__t = 0; }
    }
    function boot() {
        if (booted) return; booted = true;
        install();
        buildEntry();
        setTimeout(() => { try { buildEntry(); } catch (e) {} }, 2000);
        setInterval(tick, 20000);
        setTimeout(tick, 8000);
    }

    // ================= 界面 =================
    let viewChar = null, viewTab = 'plate', viewRoom = 'all';
    function paintPalace() {
        const box = $('palaceBox'); if (!box || !viewChar) return;
        const c = getChar(viewChar); if (!c) { box.innerHTML = '<div class="stg-empty">没有这个角色</div>'; return; }
        const p = palaceOf(c), L = p.nodes, now = Date.now();
        const pend = Math.max(0, (c.chatHistory || []).length - (p.upTo || 0));
        const tabs = [['plate', '铭牌'], ['mem', '记忆'], ['box', '事件盒'], ['ant', '约定'], ['log', '整理记录']];
        const archivedN = L.filter((n) => n.archived).length;
        let h = '<p class="hint-line">' + esc(c.name) + ' · 记忆 ' + L.length + ' 条 · 事件盒 ' + p.boxes.length + ' 个 · 已归档 ' + archivedN + ' 条 · 待整理 ' + pend + ' 楼'
            + (busy[c.id] ? ' · 正在整理…' : '') + '</p>';
        h += '<div style="display:flex;gap:6px;margin:2px 0 8px">'
            + tabs.map(([k, t]) => '<button class="ghost" data-tab="' + k + '"' + (viewTab === k ? ' style="font-weight:bold"' : '') + '>' + t + '</button>').join('')
            + '</div>';

        if (viewTab === 'plate') {
            h += '<div class="cell-group">';
            let any = false;
            PLATE_ROOMS.forEach((room) => {
                const pl = plateOf(p, room);
                if (!pl.entries.length) return; any = true;
                h += '<div class="cell-item" style="display:block;cursor:default"><div style="font-size:12px;color:var(--text-sub)">' + PLATE_TITLE[room] + ' · ' + pl.entries.length + ' 条 · v' + (pl.version || 0) + '</div>'
                    + pl.entries.map((e) => '<div style="margin-top:4px;display:flex;gap:6px;align-items:flex-start"><span style="flex:1">' + esc(e.text) + (e.tag ? ' <span style="color:var(--text-sub);font-size:12px">#' + esc(e.tag) + '</span>' : '') + '</div><button class="ghost" data-delplate="' + room + '|' + esc(e.id) + '" style="flex:0 0 auto">删</button></div>').join('')
                    + '</div>';
            });
            if (!any) h += '<div class="stg-empty">还没有铭牌。聊几轮后会自动沉淀出「TA 的事 / 我是谁 / 我们之间 / 我的领域」。</div>';
            h += '</div>';
        } else if (viewTab === 'mem') {
            const counts = {}; ROOMS.forEach((r) => counts[r] = L.filter((x) => x.room === r).length);
            h += '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px">'
                + '<button class="ghost" data-room="all"' + (viewRoom === 'all' ? ' style="font-weight:bold"' : '') + '>全部(' + L.length + ')</button>'
                + ROOMS.map((r) => '<button class="ghost" data-room="' + r + '"' + (viewRoom === r ? ' style="font-weight:bold"' : '') + '>' + ROOM_CFG[r].label + '(' + counts[r] + ')</button>').join('')
                + '</div>';
            const allList = (viewRoom === 'all' ? L : L.filter((x) => x.room === viewRoom)).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
            const list = allList.slice(0, 120);
            if (allList.length > list.length) h += '<p class="hint-line">只显示最近 120 条，检索和事件盒整理仍覆盖全部 ' + allList.length + ' 条。</p>';
            h += '<div class="cell-group">' + (list.length ? list.map((n) => {
                const r = ROOM_CFG[fixRoom(n.room)];
                return '<div class="cell-item" style="display:block;cursor:default"><div style="font-size:12px;color:var(--text-sub)">[' + r.label + '] '
                    + (n.mood && n.mood !== 'neutral' ? n.mood + ' · ' : '') + (n.importance ? '重要性' + n.importance + ' · ' : '')
                    + ageLabel(n.ts) + (n.isBoxSummary ? ' · 整合回忆' : n.archived ? ' · 已归档原文' : '') + (n.pinnedUntil && n.pinnedUntil > now ? ' · 📌' : '') + (n.src === 'game' ? ' · 一起玩' : '') + (n.vec ? '' : ' · 未向量化')
                    + '</div><div style="margin-top:2px;white-space:pre-wrap">' + esc(n.content) + '</div>'
                    + '<div style="margin-top:4px"><button class="ghost" data-del="' + esc(n.id) + '">删除</button></div></div>';
            }).join('') : '<div class="stg-empty">这个房间还没有记忆。</div>') + '</div>';
        } else if (viewTab === 'box') {
            const boxes = p.boxes.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            h += '<p class="hint-line">同一事件的碎片攒到 4 条会自动整合；原文只归档、不删除。旧记忆每次少量归组，避免突然产生大量模型请求。</p>';
            h += '<div class="cell-group">' + (boxes.length ? boxes.slice(0, 80).map((b) => {
                const sum = b.summaryNodeId ? p.nodes.find((n) => n.id === b.summaryNodeId) : null;
                return '<div class="cell-item" style="display:block;cursor:default"><div style="font-size:12px;color:var(--text-sub)">'
                    + (b.sealed ? '已封盒 · ' : '进行中 · ') + '活节点 ' + b.liveMemoryIds.length + ' · 原文 ' + b.archivedMemoryIds.length + ' · 整合 ' + (b.compressionCount || 0) + ' 次</div>'
                    + '<div style="margin-top:3px"><b>' + esc(b.name) + '</b></div>'
                    + (sum ? '<div style="margin-top:4px;white-space:pre-wrap">' + esc(sum.content) + '</div>' : '<div style="margin-top:4px;color:var(--text-sub)">等待自动整合，原始记忆保持可检索。</div>') + '</div>';
            }).join('') : '<div class="stg-empty">还没有事件盒。相同话题的新记忆会自动关联；也可以点下方按钮分批整理旧记忆。</div>') + '</div>';
        } else if (viewTab === 'ant') {
            const ants = p.ants.slice().sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || (a.dueAt || 9e15) - (b.dueAt || 9e15));
            h += '<div class="cell-group">' + (ants.length ? ants.map((a) => {
                const st = a.status === 'active' ? (a.dueAt ? dueLabel(a.dueAt) : '记着') : a.status === 'anchor' ? '人生锚点' : a.status === 'fulfilled' ? '实现了' : '落空了';
                return '<div class="cell-item" style="display:block;cursor:default"><div style="font-size:12px;color:var(--text-sub)">' + esc(st) + (a.dueAt ? ' · ' + new Date(a.dueAt).getMonth() + 1 + '月' + new Date(a.dueAt).getDate() + '日' : '') + '</div>'
                    + '<div style="margin-top:2px">' + esc(a.text) + '</div>'
                    + (a.status === 'active' ? '<div style="margin-top:4px;display:flex;gap:6px"><button class="ghost" data-ant="ful|' + esc(a.id) + '">已实现</button><button class="ghost" data-ant="dis|' + esc(a.id) + '">落空了</button></div>' : '')
                    + '</div>';
            }).join('') : '<div class="stg-empty">还没有约定。聊天里答应过的事会自动记在这里。</div>') + '</div>';
        } else {
            h += '<div class="cell-group">' + (p.log.length ? p.log.map((l) => {
                const bits = [];
                if (l.added) bits.push('新增 ' + l.added + ' 条');
                if (l.line) bits.push('读了 ' + l.line + ' 行');
                if (l.promoted) bits.push('晋升 ' + l.promoted);
                if (l.evicted) bits.push('沉入阁楼 ' + l.evicted);
                if (l.anchored) bits.push('成锚点 ' + l.anchored);
                if (l.compressed) bits.push('整合 ' + l.compressed + ' 条' + (l.box ? '到「' + l.box + '」' : ''));
                if (l.sealed) bits.push('事件盒已封存');
                if (l.rooms) bits.push('重写 ' + l.rooms.length + ' 块铭牌');
                return '<div class="cell-item" style="display:block;cursor:default"><div style="font-size:12px;color:var(--text-sub)">' + ageLabel(l.ts) + ' · ' + esc(l.what) + '</div><div>' + esc(bits.join('，') || '没有变化') + '</div></div>';
            }).join('') : '<div class="stg-empty">还没有整理记录。</div>') + '</div>';
        }

        h += '<div class="stg-btns" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">'
            + '<button class="ghost" data-a="now">立即整理</button>'
            + '<button class="ghost" data-a="plate">重写铭牌</button>'
            + '<button class="ghost" data-a="add">手动加一条</button>'
            + '<button class="ghost" data-a="bulk">批量导入</button>'
            + '<button class="ghost" data-a="boxes">整理事件盒</button>'
            + '<button class="ghost" data-a="vec">补向量</button>'
            + '<button class="ghost" data-a="sweep">全局归档</button>'
            + '<button class="ghost" data-a="clr">清空宫殿</button></div>'
            + '<p class="hint-line">全自动：聊几轮就会自己消化、自己晋升、自己更新铭牌。铭牌会一直带在提示词里，所以 TA 不会忘掉你是谁。</p>';
        box.innerHTML = h;
    }

    async function onPalace(e) {
        const t = e.target;
        if (t.dataset) {
            if (t.dataset.tab) { viewTab = t.dataset.tab; paintPalace(); return; }
            if (t.dataset.room) { viewRoom = t.dataset.room; paintPalace(); return; }
        }
        const c = getChar(viewChar); if (!c) return;
        if (t.dataset && t.dataset.delplate) {
            const [room, id] = String(t.dataset.delplate).split('|');
            if (!(await uiConfirm('删掉这条铭牌？'))) return;
            save(viewChar, (cc) => { const pl = plateOf(palaceOf(cc), room); pl.entries = pl.entries.filter((x) => x.id !== id); pl.version = (pl.version || 0) + 1; pl.updatedAt = Date.now(); });
            paintPalace(); return;
        }
        if (t.dataset && t.dataset.del) {
            if (!(await uiConfirm('删除这条记忆？'))) return;
            save(viewChar, (cc) => {
                const p = palaceOf(cc), id = t.dataset.del;
                p.nodes = p.nodes.filter((x) => x.id !== id);
                p.boxes.forEach((b) => {
                    b.liveMemoryIds = b.liveMemoryIds.filter((x) => x !== id); b.archivedMemoryIds = b.archivedMemoryIds.filter((x) => x !== id);
                    if (b.summaryNodeId === id) b.summaryNodeId = null;
                });
            });
            paintPalace(); return;
        }
        if (t.dataset && t.dataset.ant) {
            const [act, id] = String(t.dataset.ant).split('|');
            save(viewChar, (cc) => {
                const p = palaceOf(cc), a = p.ants.find((x) => x.id === id); if (!a) return;
                a.status = act === 'ful' ? 'fulfilled' : 'disappointed'; a.resolvedAt = Date.now();
                if (act === 'ful') addNode(p, { content: '我曾经期盼的事实现了：' + a.text, room: 'bedroom', tags: ['期盼实现', '温暖'], importance: 7, mood: 'grateful', src: 'ant' });
                else addNode(p, { content: '我曾经期盼但最终落空了：' + a.text, room: 'attic', tags: ['期盼落空', '遗憾'], importance: 6, mood: 'sad', src: 'ant' });
            });
            paintPalace(); return;
        }
        const a = t.dataset && t.dataset.a; if (!a) return;
        if (a === 'now') { t.disabled = true; t.textContent = '整理中…'; const n = await digest(viewChar, true); uiAlert(n ? '整理好了，新增 ' + n + ' 条' : '暂时没有新内容可整理', 1800); paintPalace(); return; }
        if (a === 'plate') { t.disabled = true; t.textContent = '重写中…'; const n = await updatePlates(viewChar, true); uiAlert(n ? '重写了 ' + n + ' 块铭牌' : '还没有足够的材料', 1800); paintPalace(); return; }
        if (a === 'boxes') {
            if (!API_KEY) { uiAlert('先配置聊天模型，事件盒需要它来整合回忆'); return; }
            t.disabled = true; t.textContent = '整合中…';
            save(viewChar, (cc) => migrateLegacy(palaceOf(cc), 4));
            const n = await compressBoxes(viewChar, true, 3);
            uiAlert(n ? '整合了 ' + n + ' 个事件盒，原文已保留' : '这次没有可整合的盒子；有共同标签的旧记忆会分批归组', 2200); paintPalace(); return;
        }
        if (a === 'add') {
            const v = await uiPrompt('加一条记忆（第一人称「我」视角）：', '');
            if (!v || !String(v).trim()) return;
            const room = await uiPrompt('放到哪个房间？(' + ROOMS.join('/') + '，默认 living_room)', 'living_room');
            await remember(viewChar, v, { room: fixRoom(room), importance: 6, src: 'manual' });
            paintPalace(); return;
        }
        if (a === 'sweep') {
            if (!API_KEY) { uiAlert('先配置聊天模型，全局归档需要它来总结归位'); return; }
            t.disabled = true; t.textContent = '归档中…';
            const n = await sweepAll(viewChar, true, 5);
            uiAlert(n ? '归档完成：校正/合并了 ' + n + ' 条，再点几次可继续扫完全部' : '这一轮没有需要调整的记忆', 2400);
            paintPalace(); return;
        }
        if (a === 'bulk') { bulkImport(viewChar).then(() => paintPalace()); return; }
        if (a === 'clr') {
            if (!(await uiConfirm('清空这个角色的整个记忆宫殿？聊天记录和其他记忆不受影响。', { ok: '清空' }))) return;
            save(viewChar, (cc) => { cc.palace = { nodes: [], boxes: [], boxSeq: 0, seq: 0, upTo: (cc.chatHistory || []).length, plates: {}, ants: [], log: [] }; });
            paintPalace(); return;
        }
        if (a === 'vec') {
            if (!embedReady()) { uiAlert('先在设置里配好向量模型（地址 / Key / 模型名）'); return; }
            t.disabled = true; t.textContent = '向量化中…';
            const cc = getChar(viewChar); if (!cc) return;
            const pend = palaceOf(cc).nodes.filter((n) => !n.vec && !n.archived).slice(0, 60);
            const vs = [];
            for (const n of pend) { const v = await embed(n.content); if (v) vs.push([n.id, v]); }
            if (vs.length) save(viewChar, (cx) => { const p = palaceOf(cx), m = {}; vs.forEach(([id, v]) => { m[id] = v; }); p.nodes.forEach((n) => { if (m[n.id]) n.vec = m[n.id]; }); });
            uiAlert('补完 ' + vs.length + ' 条', 1500); paintPalace(); return;
        }
    }

    window.openPalace = function (charId) {
        viewChar = charId || (typeof currentChatCharId !== 'undefined' && currentChatCharId) || getActiveCharId();
        viewTab = 'plate'; viewRoom = 'all';
        if (!viewChar) { uiAlert('先选一个角色'); return; }
        stageOpen('记忆宫殿', (b) => {
            b.innerHTML = '<div id="palaceBox"></div>';
            const box = $('palaceBox'); paintPalace(); box.addEventListener('click', onPalace);
        }, () => { viewChar = null; });
    };
    function buildEntry() {
        const anchor = $('mpEntry') || $('memStatus'); if (!anchor || $('palaceEntry')) return;
        const d = document.createElement('div'); d.id = 'palaceEntry'; d.className = 'cell-group'; d.style.marginTop = '10px';
        d.innerHTML = '<div class="cell-item" style="cursor:pointer"><span>记忆宫殿（铭牌 · 事件盒 · 长期记忆）</span><span class="cell-arrow">›</span></div>';
        d.firstChild.onclick = () => window.openPalace();
        anchor.insertAdjacentElement('afterend', d);
    }

    install();
    if (window.storeReady && window.storeReady.then) window.storeReady.then(boot, boot); else boot();

    window.MemPalace = {
        digest: digest, remember: remember, recall: recall, palaceBlock: palaceBlock,
        palaceCfg: palaceCfg, embed: embed, cosine: cosine, cacheQuery: cacheQuery,
        updatePlates: updatePlates, consolidate: consolidate, palaceOf: palaceOf,
        compressBoxes: compressBoxes, migrateLegacy: migrateLegacy, sweepAll: sweepAll
    };
})();
