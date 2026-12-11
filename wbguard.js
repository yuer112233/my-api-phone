/* wbguard.js —— 让 AI 更不容易漏看世界书
 * 1) 这次提示词里真的带了世界书时，在提示词末尾加一句「回复前对照世界书」（模型对结尾的内容最敏感）
 * 2) 记录每次聊天实际带入了几本书 / 几条词条：带入情况有变化时轻提示一次（世界书页里可以关掉）
 * 3) 角色没绑定任何世界书、或绑定了但这次一条都没触发时，轻提示里会直接说清楚原因
 * 只往提示词里加一行文字，不会改动世界书自己的数据。 */
(function () {
    'use strict';
    var TAG = '【世界书提醒】';
    var REMIND = '上面「【世界书设定】」是这个世界不能违背的设定：回复前先对照一遍，提到相关的人、事、规则时按设定里写的来，不要忘记，也不要自己编一套。';
    var lastSig = {}, lastInfo = null;

    function has(n) { try { return typeof window[n] === 'function'; } catch (e) { return false; } }
    function tipOn() { try { return has('getBool') ? getBool('wbHitTip', true) : true; } catch (e) { return true; } }

    // 一本书（或通用设定）这次有几条词条会被带入；除词条外的设定项（世界观 / 规则 / 补充等）有内容也算
    function sourceInfo(d, name, ctx, scene) {
        d = d || {};
        var es = d.entries || [], hit = 0, base = false;
        es.forEach(function (e) { try { if (entryHit(e, ctx, scene)) hit++; } catch (x) { } });
        try { var copy = {}; for (var k in d) { if (k !== 'entries') copy[k] = d[k]; } base = !!composeWB(copy, ctx, scene); } catch (x) { }
        return { name: name, hit: hit, total: es.length, base: base };
    }

    function stats(c, msg, off) {
        var scene = off ? 'offline' : 'online', ctx = recentCtx(c, msg), out = [];
        var gi = sourceInfo(getGlobalWorld() || {}, '通用设定', ctx, scene);
        if (gi.hit || gi.base) out.push(gi);
        var all = getWorlds(), ids = worldIdsOfChar(c), bound = 0;
        ids.forEach(function (id) {
            var w = all.filter(function (x) { return x.id === id; })[0];
            if (!w) return;
            bound++;
            out.push(sourceInfo(w.data || {}, w.name || '世界书', ctx, scene));
        });
        var used = out.filter(function (o) { return o.hit || o.base; }), hits = 0;
        out.forEach(function (o) { hits += o.hit; });
        return { sources: out, used: used.length, hits: hits, bound: bound, owned: all.length };
    }

    function message(st) {
        if (st.used) return '世界书：这次带入了 ' + st.used + ' 份设定（共 ' + st.hits + ' 条词条）';
        if (!st.bound) return st.owned ? '世界书：这个角色还没有绑定任何世界书，TA 现在读不到。到「世界书」里勾选这个角色就行' : '';
        return '世界书：已绑定 ' + st.bound + ' 本，但这次没有内容被带入（触发词没出现、线上线下不符，或词条被关了）';
    }

    function report(charId, userMessage) {
        var id = charId || (has('getActiveCharId') ? getActiveCharId() : null);
        var c = id && has('getChar') ? getChar(id) : null;
        if (!c) return;
        var off = has('isOffline') && isOffline(c);
        var st = stats(c, userMessage, off);
        lastInfo = { charId: id, ts: Date.now(), scene: off ? 'offline' : 'online', used: st.used, hits: st.hits, bound: st.bound, sources: st.sources };
        var sig = JSON.stringify([st.bound, st.sources.map(function (o) { return o.name + ':' + o.hit + ':' + (o.base ? 1 : 0); })]);
        if (lastSig[id] === sig) return;
        lastSig[id] = sig;
        var m = message(st);
        if (m && tipOn() && has('uiAlert')) { try { uiAlert(m, 3200); } catch (e) { } }
    }

    function install() {
        var old = window.buildChatMessages;
        if (typeof old !== 'function') return false;
        if (old.__wbg) return true;
        var nf = function (userMessage, useHistory, charId, opts) {
            var r = old.apply(this, arguments);
            try {
                if (!r || !r[0] || r[0].role !== 'system') return r;
                var s = String(r[0].content || '');
                if (s.indexOf('【世界书设定】') >= 0 && s.indexOf(TAG) < 0) r[0].content = s + '\n\n' + TAG + REMIND;
                if (opts && opts.chat && !opts.noRulebook && !opts.noTimeCheck) report(charId, userMessage);
            } catch (e) { }
            return r;
        };
        nf.__wbg = 1; window.buildChatMessages = nf;
        return true;
    }
    (function tryInstall(n) { if (!install() && n < 20) setTimeout(function () { tryInstall(n + 1); }, 300); })(0);

    // 世界书页里的开关：聊天时提示「这次带入了几本」
    function wire() {
        var chk = document.getElementById('wbHitChk');
        if (!chk || chk.__wbg) return;
        chk.__wbg = 1; chk.checked = tipOn();
        chk.addEventListener('change', function () { try { store.setItem('wbHitTip', chk.checked ? 'true' : 'false'); } catch (e) { } });
    }
    wire(); setTimeout(wire, 1500); setTimeout(wire, 4000);

    window.WBGuard = { last: function () { return lastInfo; }, stats: stats };
})();
