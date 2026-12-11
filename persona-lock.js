/* persona-lock.js —— 设定加固：让 AI 真的按世界书 / 人设来说话
 *
 * 问题：世界书明明带进提示词了，AI 还是写得像通用助手。原因通常是——世界书放在提示词靠前的位置，
 *       后面又叠了一大堆通用说话规则，末尾只有一句「请对照世界书」的指针，模型读到最后已经忘了设定里写的是什么。
 * 做法（只改发给 AI 的提示词，不改任何已存的数据；出错就原样放行）：
 *  ① 设定回顾：在提示词的最末尾（模式锁之前），把这一轮真正生效的「规则 / 边界 / 常驻设定 / 称呼 / 说话示范」
 *     原文再摘要贴一遍，并明确「和上面通用说话要求冲突时，以这里为准」。离回复最近，模型最不容易漏。
 *  ② 词条每次都带入（可选，默认关）：忽略关键词触发，所有开着的词条都带进来。世界书很大时会多花 token。
 *  ③ 体检：设置里可以查看「上一次实际发给 AI 的提示词」——有没有世界书、每段多长、有几条词条命中，一眼看出问题在哪。
 * 开关：plOn（设定加固，默认开）、wbAlways（词条每次都带入，默认关）。 */
(function () {
    'use strict';
    var $ = function (i) { return document.getElementById(i); };
    function g(k, d) { try { var v = store.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
    function sset(k, v) { try { store.setItem(k, v); } catch (e) { } }
    function has(n) { try { return typeof window[n] === 'function'; } catch (e) { return false; } }
    function on(k, d) { return g(k, d ? '1' : '0') === '1'; }
    function clip(s, n) { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; }

    // ---------- ② 词条每次都带入 ----------
    function installAlways() {
        var orig = window.entryHit;
        if (typeof orig !== 'function' || orig.__plk) return typeof orig === 'function';
        var nf = function (e, ctx, scene) {
            try {
                if (on('wbAlways', false)) {
                    if (!e || e.on === false) return false;
                    scene = scene || 'online'; var sc = e.scene || 'both';
                    if (scene !== 'any' && sc !== 'both' && sc !== scene) return false;
                    return true;
                }
            } catch (x) { }
            return orig.apply(this, arguments);
        };
        nf.__plk = 1; window.entryHit = nf; return true;
    }

    // ---------- ① 设定回顾 ----------
    var CAP = { rules: 500, forbid: 400, entry: 220, entries: 6, entriesTotal: 1300, samples: 520, total: 2600 };
    function sources(c) {
        var out = [], gw = {}; try { gw = getGlobalWorld() || {}; } catch (e) { }
        out.push({ name: '通用设定', d: gw });
        try { var all = getWorlds(); worldIdsOfChar(c).forEach(function (id) { var w = all.filter(function (x) { return x.id === id; })[0]; if (w) out.push({ name: w.name || '世界书', d: w.data || {} }); }); } catch (e) { }
        return out;
    }
    function recap(c, userMessage, scene) {
        var src = sources(c), ctx = recentCtx(c, userMessage), L = [], ents = [], calls = [], rules = [], forbid = [], samples = [];
        src.forEach(function (s) {
            var d = s.d || {};
            if (d.rules) rules.push(clip(d.rules, CAP.rules));
            if (d.forbid) forbid.push(clip(d.forbid, CAP.forbid));
            if (d.samples) samples.push(String(d.samples).trim().slice(0, CAP.samples));
            if (d.callTa) calls.push('我叫你：' + d.callTa);
            if (d.callMe) calls.push('你叫我：' + d.callMe);
            (d.entries || []).forEach(function (e) {
                try { if ((e.pos || 'system') !== 'depth' && entryHit(e, ctx, scene)) ents.push(e); } catch (x) { }
            });
        });
        ents.sort(function (a, b) { return entryPrio(b) - entryPrio(a); });
        var eLines = [], used = 0;
        ents.slice(0, CAP.entries).forEach(function (e) {
            var t = e.key ? e.key + '：' + clip(e.text, CAP.entry) : clip(e.text, CAP.entry);
            if (used + t.length > CAP.entriesTotal) return; used += t.length; eLines.push('- ' + t);
        });
        if (!rules.length && !forbid.length && !eLines.length && !samples.length && !calls.length) return '';
        L.push('\n\n【设定回顾——回复前最后核对一遍。这里写的和上面任何通用说话要求冲突时，一律以这里和角色设定为准】');
        if (rules.length) L.push('规则：' + rules.join('；'));
        if (forbid.length) L.push('边界（碰到这些情况时，用符合你性格的方式自然化解，再回到我们聊的事）：' + forbid.join('；'));
        if (calls.length) L.push('称呼：' + calls.slice(0, 2).join('；'));
        if (eLines.length) L.push('这一轮生效的设定：\n' + eLines.join('\n'));
        if (samples.length) L.push('说话示范（学这种口气和节奏，用你自己的话重新说）：\n' + samples.join('\n'));
        L.push('你是「' + (c.name || '角色') + '」本人：用这个人自己的口气和节奏说话，想到什么说什么，有态度、有小情绪、带一点具体的小细节；设定里写了的，照设定来；设定里没写的细节，顺着我们聊过的事往下说，或者用含糊一点的说法轻轻带过。');
        var t = L.join('\n'); return t.length > CAP.total ? t.slice(0, CAP.total) : t;
    }

    // ---------- 体检用：记下最近一次发出去的系统提示词 ----------
    var last = null;
    function remember(c, s, userMessage, scene, recapText) {
        var heads = [], re = /【([^】]{1,16})】/g, m, pos = [];
        while ((m = re.exec(s))) pos.push({ n: m[1], i: m.index });
        pos.forEach(function (p, k) { heads.push({ n: p.n, len: (k + 1 < pos.length ? pos[k + 1].i : s.length) - p.i }); });
        var ctx = '', hit = 0, total = 0;
        try { ctx = recentCtx(c, userMessage); sources(c).forEach(function (x) { (x.d.entries || []).forEach(function (e) { total++; try { if (entryHit(e, ctx, scene)) hit++; } catch (z) { } }); }); } catch (e) { }
        last = { name: c.name, ts: Date.now(), text: s, len: s.length, hasWB: s.indexOf('【世界书设定】') >= 0, recap: !!recapText, hit: hit, total: total, bound: (function () { try { return worldIdsOfChar(c).length; } catch (e) { return 0; } })(), heads: heads, always: on('wbAlways', false) };
    }

    // ---------- 挂到 buildChatMessages 上 ----------
    function install() {
        var old = window.buildChatMessages;
        if (typeof old !== 'function') return false; if (old.__plk) return true;
        var nf = function (userMessage, useHistory, charId, opts) {
            var r = old.apply(this, arguments);
            try {
                if (!r || !r[0] || r[0].role !== 'system') return r;
                var id = charId || (has('getActiveCharId') ? getActiveCharId() : null), c = id && has('getChar') ? getChar(id) : null; if (!c) return r;
                var scene = (has('isOffline') && isOffline(c)) ? 'offline' : 'online', s = String(r[0].content || ''), add = '';
                if (on('plOn', true) && opts && opts.chat) {
                    add = recap(c, userMessage, scene);
                    if (add) {
                        var lock = (scene === 'offline' ? (typeof MODE_LOCK_OFF !== 'undefined' ? MODE_LOCK_OFF : '') : (typeof MODE_LOCK_ON !== 'undefined' ? MODE_LOCK_ON : '')), at = lock ? s.lastIndexOf(lock) : -1;
                        s = at >= 0 ? s.slice(0, at) + add + s.slice(at) : s + add;   // 放在模式锁之前：模式锁依旧是最后一句
                        r[0].content = s;
                    }
                }
                if (opts && opts.chat && !opts.noRulebook) remember(c, s, userMessage, scene, add);   // mind.js 的体检调用不记，免得盖掉真实的上一次
            } catch (e) { }
            return r;
        };
        nf.__plk = 1; window.buildChatMessages = nf; return true;
    }

    // ---------- 设置面板 ----------
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function view() {
        if (!last) { try { uiAlert('还没有记录：先和 TA 聊一句，再来看', 2600); } catch (e) { } return; }
        var d = last, old = $('plView'); if (old) old.remove();
        var verdict = !d.bound ? '⚠ 这个角色没有绑定任何世界书（通用设定除外）' : !d.hasWB ? '⚠ 绑定了 ' + d.bound + ' 本，但这次提示词里没有世界书内容（可能触发词没出现、线上线下不符、或词条被关了）' : '✓ 世界书已带入：词条命中 ' + d.hit + ' / 共 ' + d.total + ' 条' + (d.hit < d.total && !d.always ? '（没命中的是关键词触发的，想每次都带可以打开「词条每次都带入」）' : '');
        var box = document.createElement('div'); box.id = 'plView';
        box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:var(--bg,#fff);color:var(--text,#222);display:flex;flex-direction:column;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)';
        box.innerHTML = '<div style="display:flex;gap:8px;align-items:center;padding:12px 14px;border-bottom:1px solid rgba(128,128,128,.25)"><b style="flex:1">上次发给 AI 的提示词 · ' + esc(d.name) + '</b><button id="plCopy" class="btn-small" type="button">复制</button><button id="plClose" class="btn-small" type="button">关闭</button></div>'
            + '<div style="padding:10px 14px;font-size:13px;line-height:1.7;border-bottom:1px solid rgba(128,128,128,.25)">' + esc(verdict) + '<br>设定加固：' + (d.recap ? '本轮已在末尾加了「设定回顾」' : '本轮没有加（已关闭，或没有可回顾的内容）') + '<br>总长 ' + d.len + ' 字 · 各段：' + d.heads.slice(0, 24).map(function (h) { return esc(h.n) + ' ' + h.len; }).join(' ｜ ') + '</div>'
            + '<pre style="flex:1;overflow:auto;margin:0;padding:12px 14px;font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-all">' + esc(d.text) + '</pre>';
        (document.querySelector('.phone') || document.body).appendChild(box);
        $('plClose').onclick = function () { box.remove(); };
        $('plCopy').onclick = function () { try { navigator.clipboard.writeText(d.text).then(function () { uiAlert('已复制', 1400); }); } catch (e) { } };
    }
    function inject() {
        try {
            if ($('plBox')) return; var anchor = $('visionSep'); if (!anchor) return;
            var box = document.createElement('div'); box.id = 'plBox';
            box.innerHTML = '<div class="cell-item"><span>设定加固（回复前再核对一遍设定）</span><input type="checkbox" id="plOn" class="ios-switch"></div>'
                + '<p class="hint-line">开着：每次聊天，会在提示词最末尾把这一轮生效的世界书规则、边界、常驻设定、称呼和说话示范再贴一遍，并说明「和通用说话要求冲突时以设定为准」。TA 不按设定说话、写得像客服 / 小助手时，建议开着。</p>'
                + '<div class="cell-item"><span>世界书词条每次都带入</span><input type="checkbox" id="wbAlways" class="ios-switch"></div>'
                + '<p class="hint-line">默认关。打开后，不管聊天里有没有出现触发词，所有开着的词条都会带进提示词（线上 / 线下场景不符的除外）。世界书很大时会多花 token。</p>'
                + '<div class="cell-item"><span>看看 AI 实际收到了什么</span><button id="plViewBtn" class="btn-small" type="button">查看上次提示词</button></div>';
            anchor.parentNode.insertBefore(box, anchor.nextSibling);
            var a = $('plOn'), b = $('wbAlways');
            a.checked = on('plOn', true); a.onchange = function () { sset('plOn', a.checked ? '1' : '0'); };
            b.checked = on('wbAlways', false); b.onchange = function () { sset('wbAlways', b.checked ? '1' : '0'); };
            $('plViewBtn').onclick = view;
        } catch (e) { }
    }

    function boot() { installAlways(); install(); inject(); }
    boot(); document.addEventListener('DOMContentLoaded', boot);
    [800, 2000, 4500].forEach(function (t) { setTimeout(boot, t); });
    window.PersonaLock = { last: function () { return last; }, recap: recap };
})();
