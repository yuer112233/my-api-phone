/* memapi.js —— 单独的「记忆总结」接口 + 总结不缩水
 *
 * ① 在「设置」里可以随时切换：记忆总结用【聊天接口】（默认，和原来一样）还是【单独的记忆总结接口】。
 *    单独接口的地址 / Key / 模型，留空的项 = 同聊天接口。聊天本身永远走主接口，只有「整理记忆」走这里。
 *    整理记忆 = 近期记忆册、长期记忆、记忆账本、剧场前情提要。
 * ② 「总结不缩水」（默认开）：
 *    · 整理时读得更完整（每句话不再截到 160 字，一段聊天的上限从 3600 字放宽到 16000 字）
 *    · 记忆条目的字数上限放宽（近期记忆 140→400 字、长期记忆 900→1800 字、账本每条 90→200 字）
 *    · 接口因为长度把输出截断了，自动接着写完，不会断在半句
 *    · 失败自动重试（最多 3 次；Key 不对这类重试没用的错误除外），不会因为偶尔抖一下就漏掉一轮整理
 *    · 给整理助手加一条「逐段读完、不漏项」的要求
 *    代价：每次整理会多花一些 token。关掉就回到原来的精简写法。
 * 对外：window.memCompletion(messages, temperature)、memReady()、memCfg()、mq(精简值, 完整值)。 */
(function () {
    'use strict';
    var $ = function (i) { return document.getElementById(i); };
    function g(k, d) { try { var v = store.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
    function s(k, v) { try { store.setItem(k, v); } catch (e) { } }
    function toast(m, ms) { try { uiAlert(m, ms || 2600); } catch (e) { try { alert(m); } catch (e2) { } } }

    function cfg() {
        var sep = g('memApiMode', 'main') === 'sep', full = g('memFull', '1') !== '0', retry = g('memRetry', '1') !== '0';
        var url = API_URL, key = API_KEY, model = API_MODEL;
        if (sep) {
            var u = normalizeChatUrl(String(g('memApiUrl', '')).trim()); if (!u.error && u.url) url = u.url;
            var k = cleanApiKey(String(g('memApiKey', '')).trim()).key; if (k) key = k;
            var m = String(g('memApiModel', '')).trim(); if (m) model = m;
        }
        return { sep: sep, full: full, retry: retry, url: url, key: key, model: model };
    }
    window.memCfg = cfg;
    window.memReady = function () { try { return !!cfg().key; } catch (e) { return !!API_KEY; } };
    window.mq = function (lean, full) { try { return cfg().full ? full : lean; } catch (e) { return lean; } };

    var RULE = '\n\n【完整性要求】先把上面的全部内容从头读到尾再整理，不要只看开头或结尾；约定、承诺、日期、称呼变化、我透露的个人信息与喜好、情绪转折、双方说过的重要的话，一条都不要漏；不确定的地方照原话记，不要编造、不要凭印象补。';
    var AUTH = /401|403|unauthor|invalid.{0,12}key|incorrect api key|密钥|API Key|Key 里/i;
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

    async function once(c, messages, temperature, maxTok) {
        var body = { model: c.model, messages: messages, stream: false };
        if (temperature != null) body.temperature = temperature;
        if (maxTok) body.max_tokens = maxTok;
        var r = await apiFetch(c.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key }, body: JSON.stringify(body) });
        if (!r.ok) throw await apiFail(r);
        var j = await apiJson(r), ch = j.choices[0];
        var t = String(ch.message.content == null ? '' : ch.message.content).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim();
        return { text: t, cut: ch.finish_reason === 'length' };
    }

    async function memCompletion(messages, temperature, opts) {
        var c = cfg();
        if (!c.key) throw new Error(c.sep ? '请先填记忆总结接口的 Key（或留空 = 同聊天 Key，但聊天 Key 也是空的）' : '请先填入API Key');
        var msgs = messages.map(function (m) { return { role: m.role, content: m.content }; });
        if (c.full) { for (var i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') { msgs[i].content = String(msgs[i].content) + RULE; break; } }
        var tries = (c.full && c.retry && !(opts && opts.once)) ? 3 : 1, last;   // memRetry 关掉 = 一次总结只调一次接口，失败就等下一轮
        for (var a = 0; a < tries; a++) {
            try {
                var r = await once(c, msgs, temperature, c.full ? 4000 : 0), text = r.text;
                for (var k = 0; c.full && c.retry && r.cut && k < 2; k++) {    // 被长度截断：接着写，不让记忆断在半句
                    r = await once(c, msgs.concat([{ role: 'assistant', content: text }, { role: 'user', content: '你的上一段输出因为长度被截断了。请从断掉的地方原样接着写完，不要重复已经写过的内容，不要加任何解释。' }]), temperature, 4000);
                    text += r.text;
                }
                if (!String(text).trim()) throw new Error('接口返回了空内容');
                return text;
            } catch (e) {
                last = e;
                if (AUTH.test(String(e && e.message))) break;
                if (a < tries - 1) await sleep(1500 * (a + 1));
            }
        }
        throw last;
    }
    window.memCompletion = memCompletion;

    // ---------- 设置面板 ----------
    function stat() {
        var el = $('memApiStat'); if (!el) return; var c = cfg();
        el.textContent = '现在：' + (c.sep ? '单独接口 · ' + c.model : '和聊天用同一个接口 · ' + c.model) + ' ｜ 完整模式：' + (c.full ? '开' : '关') + ' ｜ 重试续写：' + (c.full && c.retry ? '开' : '关');
    }
    function inject() {
        try {
            if ($('memApiBox')) return; var anchor = $('visionSep'); if (!anchor) return;
            var box = document.createElement('div'); box.id = 'memApiBox';
            box.innerHTML = '<div class="cell-item"><span>记忆总结用哪个接口</span><select id="memApiMode" class="input-text" style="width:auto;margin:0"><option value="main">和聊天用同一个</option><option value="sep">用单独的记忆总结接口</option></select></div>'
                + '<div id="memApiSep" style="display:none">'
                + '<div class="cell-item"><span>总结接口地址</span><input id="memApiUrl" class="input-text" style="width:58%;margin:0" placeholder="留空=同聊天接口"></div>'
                + '<div class="cell-item"><span>总结 Key</span><input id="memApiKey" type="password" class="input-text" style="width:58%;margin:0" placeholder="留空=同聊天 Key"></div>'
                + '<div class="cell-item"><span>总结模型</span><input id="memApiModel" class="input-text" style="width:58%;margin:0" placeholder="留空=同聊天模型"></div>'
                + '<div class="xmp-attach"><button type="button" class="btn-secondary xmp-pull" id="memApiPull">拉取模型（按用途 / 厂商分类，点选，不用自己复制）</button></div>'
                + '<p class="hint-line">只有「整理记忆」走这里（近期记忆册、长期记忆、记忆账本、剧场前情提要）；聊天本身还是用上面的聊天接口。适合拿一个便宜、上下文长、不容易漏事的模型专门做总结。</p></div>'
                + '<div class="cell-item"><span>总结不缩水（完整模式）</span><input type="checkbox" id="memFull" class="ios-switch"></div>'
                + '<p class="hint-line">开着：整理时读完整段聊天、不再把每句话截短，记忆条目的字数上限放宽，输出被截断会自动接着写，失败自动重试，并要求助手「逐段读完、不漏项」。代价是每次整理多花一点 token。关掉就回到原来的精简写法。</p>'
                + '<div class="cell-item"><span>失败自动重试 / 截断自动续写</span><input type="checkbox" id="memRetry" class="ios-switch"></div>'
                + '<p class="hint-line">开着：接口出错会自动重试（最多 3 次），输出被截断会自动续写（最多 2 次），记得更稳，但每次重试和续写接口都会各收一次费用。想让一次总结只收一次费用，就关掉；代价是偶尔失败时那一轮要等下次再补。</p>'
                + '<div class="cell-item"><span id="memApiStat" style="font-size:12px;color:var(--text-sub)"></span><button id="memApiTest" class="btn-small" type="button">测试连接</button></div>'
                + '<div id="memApiRes" class="hint-line" style="display:none;white-space:pre-wrap;word-break:break-all"></div>';
            anchor.parentNode.insertBefore(box, anchor.nextSibling);
            var mode = $('memApiMode'), sepBox = $('memApiSep');
            function paint() { sepBox.style.display = mode.value === 'sep' ? '' : 'none'; stat(); }
            mode.value = g('memApiMode', 'main'); mode.onchange = function () { s('memApiMode', mode.value); paint(); };
            ['memApiUrl', 'memApiKey', 'memApiModel'].forEach(function (k) {
                var el = $(k); el.value = g(k, ''); el.onchange = function () { s(k, el.value.trim()); stat(); };
            });
            var fl = $('memFull'); fl.checked = g('memFull', '1') !== '0'; fl.onchange = function () { s('memFull', fl.checked ? '1' : '0'); stat(); };
            var rt = $('memRetry'); rt.checked = g('memRetry', '1') !== '0'; rt.onchange = function () { s('memRetry', rt.checked ? '1' : '0'); stat(); };
            // 输入框里刚填的内容先存起来（手机上点按钮时 change 事件不一定先触发）
            function sync() {
                s('memApiMode', mode.value);
                ['memApiUrl', 'memApiKey', 'memApiModel'].forEach(function (k) { s(k, $(k).value.trim()); });
                s('memFull', fl.checked ? '1' : '0'); s('memRetry', rt.checked ? '1' : '0'); stat();
            }
            // 拉取模型用的地址和 Key：总结接口填了用总结接口的，没填就用聊天接口当前填的
            function creds() {
                var url = '', key = '';
                try { var ur = normalizeChatUrl(($('inputApiUrl') && $('inputApiUrl').value) || API_URL); url = (!ur.error && ur.url) || API_URL; } catch (e) { url = API_URL; }
                try { key = cleanApiKey(($('inputApiKey') && $('inputApiKey').value) || API_KEY).key || API_KEY; } catch (e) { key = API_KEY; }
                var uv = $('memApiUrl').value.trim(), kv = $('memApiKey').value.trim();
                if (uv) { try { var r = normalizeChatUrl(uv); if (!r.error && r.url) url = r.url; } catch (e) { } }
                if (kv) { try { key = cleanApiKey(kv).key || key; } catch (e) { key = kv; } }
                return { url: url, key: key };
            }
            $('memApiPull').onclick = function () {
                sync();
                if (!window.XSJ_MODELS || !XSJ_MODELS.open) { toast('模型选择面板没有加载出来，请直接手填模型名'); return; }
                var c = creds(), inp = $('memApiModel');
                if (!c.key) { toast('请先填好总结 Key（留空会用聊天 Key，但聊天 Key 也是空的）。', 3200); return; }
                XSJ_MODELS.open({
                    purpose: 'mem', title: '选择记忆总结模型', url: c.url, key: c.key, current: inp.value.trim(),
                    onPick: function (id) { inp.value = id; s('memApiModel', id); stat(); toast('已选择：' + id + '，可以点「测试连接」试试', 2600); }
                });
            };
            // 测试：不是只 ping 一下，而是拿一小段假聊天真的做一次总结，把结果摆出来，能直接看这个模型整理得好不好
            var SAMPLE = [['我', '我下周六要去面试，有点紧张，是我第一次面试设计岗'], ['小夏', '怕什么呀，你作品集不是都准备好了吗，我帮你看过的'], ['我', '嗯，你上次说那个配色很好看，我就都保留了。对了我不吃香菜，你记一下'], ['小夏', '记住啦，不吃香菜。那你面试完请我喝奶茶，说好了哦'], ['我', '好！说好了，面试完第一时间请你']];
            $('memApiTest').onclick = async function () {
                var b = $('memApiTest'), res = $('memApiRes'); if (b.disabled) return;
                sync(); var c = cfg(), t0 = Date.now(), tm;
                b.disabled = true; b.textContent = '测试中…'; res.style.display = '';
                res.textContent = '正在测试：' + (c.sep ? '单独的记忆总结接口' : '聊天接口') + ' · ' + c.model + ' …';
                try {
                    var chat = SAMPLE.map(function (x) { return x[0] + '：' + x[1]; }).join('\n');
                    var out = await Promise.race([
                        memCompletion([{ role: 'system', content: '你是对话记忆整理助手，只输出整理结果本身，不要解释。' }, { role: 'user', content: '下面是「我」和小夏的一段聊天记录。请整理成一条「近期记忆」：第三人称，写清发生了什么事、约定与承诺、我透露的个人信息与喜好。\n\n聊天记录：\n' + chat }], 0.4, { once: true }),
                        new Promise(function (_, rj) { tm = setTimeout(function () { rj(new Error('等了 45 秒还没有回应：接口太慢，或者地址不通')); }, 45000); })
                    ]);
                    clearTimeout(tm); out = String(out).replace(/\s+/g, ' ').trim();
                    var sec = ((Date.now() - t0) / 1000).toFixed(1), good = /面试/.test(out) && /(香菜)/.test(out) && /奶茶/.test(out);
                    res.textContent = (good ? '✓ 能用' : '⚠ 通了，但样例总结漏了几件事（面试 / 不吃香菜 / 请奶茶），这个模型整理得可能不够全，可以换一个再试')
                        + '\n测的是：' + (c.sep ? '单独接口' : '聊天接口') + ' · ' + c.model + ' · 耗时 ' + sec + ' 秒'
                        + '\n样例总结：' + out.slice(0, 200) + (out.length > 200 ? '…' : '');
                } catch (e) {
                    clearTimeout(tm);
                    res.textContent = '✗ 没通：' + String((e && e.message) || e).slice(0, 220) + '\n测的是：' + (c.sep ? '单独接口' : '聊天接口') + ' · ' + c.model + '\n可以先点「拉取模型」确认地址和 Key 能连上，再从列表里选模型名。';
                }
                clearTimeout(tm); b.disabled = false; b.textContent = '测试连接';
            };
            paint();
        } catch (e) { }
    }
    if (document.readyState !== 'loading') inject(); document.addEventListener('DOMContentLoaded', inject);
    setTimeout(inject, 1500); setTimeout(inject, 4000);
})();
