/* radio.js —— 深夜电台（凛凛调频）
 * 三个台：90.6 故事台 / 97.3 夜话台 / 104.1 音乐台。
 * AI 写播出稿 → 按行拆成「念 / 放歌 / 音效 / 停顿」，边生成边播，不用等一整段写完。
 * 念：优先用设置里的语音引擎，没有就退回浏览器自带朗读。
 * 歌：走「一起听」里填的网易云中转；没接上就跳过并说明。
 */
(function () {
    'use strict';
    var $ = function (id) { return document.getElementById(id); };
    var esc = function (s) { return escapeHtml(String(s == null ? '' : s)); };
    var KEY_EP = 'radio_ep', KEY_CH = 'radio_ch';

    var CH = [
        { f: '90.6', id: 'story', name: '故事台', sub: '把今晚讲成一个故事', tone: '你在讲一个原创的、慢节奏的深夜短篇故事，一次讲一小段，像连载。不要总结、不要解释写法，就讲故事本身：具体的物件、光、声音、动作。' },
        { f: '97.3', id: 'talk', name: '夜话台', sub: '接住情绪，聊两句', tone: '你是一个听得懂人的深夜主播。你不是心理医生，不给建议清单，只陪着说几句话，偶尔轻轻问一句。' },
        { f: '104.1', id: 'music', name: '音乐台', sub: '一首歌，一段话', tone: '你每段都先讲一小段和歌有关的记忆或场景，再放一首歌。选歌要贴题，用 [song:歌名|歌手] 标记。' }
    ];

    var ch = CH[0];
    var playing = false, stopFlag = false, gen = 0, seg = 0;
    var feed = [], savedEp = [], pending = '';
    var audio = null, audioRes = null;

    // ---------- 小工具 ----------
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function nowTime() { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
    function box() { return $('rdFeed'); }
    function scrollBottom() { var b = box(); if (b) b.scrollTop = b.scrollHeight; }

    function pushLine(role, text) {
        var line = { r: role, t: text, ts: nowTime() };
        feed.push(line);
        if (feed.length > 120) feed.shift();
        var b = box(); if (!b) return;
        var d = document.createElement('div');
        d.className = 'rd-line rd-' + role;
        if (role === 'dj') d.innerHTML = '<span class="rd-t">' + line.ts + '</span>' + esc(text);
        else if (role === 'song') d.innerHTML = '<span class="rd-t">' + line.ts + '</span>♪ ' + esc(text);
        else if (role === 'caller') d.innerHTML = '<span class="rd-t">' + line.ts + '</span><b>听众</b>　' + esc(text);
        else d.innerHTML = '<span class="rd-t">' + line.ts + '</span><i>' + esc(text) + '</i>';
        b.appendChild(d);
        scrollBottom();
        saveEp();
    }
    function clearFeed() { feed = []; var b = box(); if (b) b.innerHTML = ''; }

    function saveEp() {
        try {
            var keep = feed.filter(function (x) { return x.r === 'dj' || x.r === 'song' || x.r === 'caller'; }).slice(-80);
            store.setItem(KEY_EP, JSON.stringify({ d: new Date().toDateString(), ch: ch.id, lines: keep }));
        } catch (e) { }
    }
    function loadEp() {
        try { var o = JSON.parse(store.getItem(KEY_EP) || 'null'); savedEp = (o && o.lines) || []; } catch (e) { savedEp = []; }
    }
    function loadCh() {
        var id = '';
        try { id = store.getItem(KEY_CH) || ''; } catch (e) { }
        CH.forEach(function (c) { if (c.id === id) ch = c; });
    }

    // ---------- 声音 ----------
    function say(text) {
        return new Promise(function (res) {
            var t = String(text || '').replace(/[（(][^）)]{0,12}[）)]/g, '').trim();
            if (!t) { res(); return; }
            var done = false, fin = function () { if (!done) { done = true; res(); } };
            var guard = setTimeout(fin, Math.min(70000, 3500 + t.length * 340));
            function after() { clearTimeout(guard); fin(); }
            var prov = window.ttsProvider ? window.ttsProvider() : 'off';
            if (prov && prov !== 'off' && window.ttsSpeak) {
                try { window.ttsSpeak(t, null, { force: true }).then(after, after); }
                catch (e) { after(); }
                return;
            }
            if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) {
                setTimeout(after, Math.max(900, t.length * 150)); return;
            }
            var u = new SpeechSynthesisUtterance(t);
            u.lang = 'zh-CN'; u.rate = 0.94; u.pitch = 0.9; u.volume = 1;
            u.onend = after; u.onerror = after;
            try { speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { after(); }
        });
    }

    function stopSound() {
        try { if (window.ttsStop) window.ttsStop(); } catch (e) { }
        try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) { }
        stopAudio();
    }
    function stopAudio() {
        var r = audioRes;
        audioRes = null;
        if (audio) { try { audio.pause(); } catch (e) { } audio = null; }
        if (r) r();
    }
    function playUrl(url) {
        return new Promise(function (res) {
            stopAudio();
            audioRes = res;
            var a = new Audio(url);
            a.preload = 'auto'; a.volume = 0.92;
            audio = a;
            var fin = function () { if (audio === a) { audio = null; audioRes = null; } res(); };
            a.onended = fin; a.onerror = fin;
            var p = a.play();
            if (p && p.catch) p.catch(function () { fin(); });
        });
    }
    async function playSong(it) {
        var title = it.name + (it.ar ? ' · ' + it.ar : '');
        if (!window.NCM || !window.NCM.base || !window.NCM.base()) {
            pushLine('song', title + '（还没接上网易云中转，先跳过这首歌）');
            await sleep(600);
            return;
        }
        pushLine('song', title);
        try {
            var list = await window.NCM.search(it.name + (it.ar ? ' ' + it.ar : ''));
            var first = list && list[0];
            if (!first) { pushLine('fx', '没能找到这首歌，先继续说下去。'); return; }
            var r = await window.NCM.songUrl(first.id);
            if (!r || !r.url) { pushLine('fx', '《' + first.name + '》暂时放不了（可能要会员），跳过。'); return; }
            await playUrl(r.url);
        } catch (e) {
            pushLine('fx', '放歌失败：' + ((e && e.message) || e));
        }
    }

    // ---------- 稿子 ----------
    function buildSys() {
        return '你是「凛凛调频」的深夜主播。声音低、慢，不吵，不热情过头。\n'
            + '当前频率 ' + ch.f + '，台名「' + ch.name + '」。' + ch.tone + '\n'
            + '输出规则（必须遵守）：\n'
            + '1. 直接输出要念出来的稿子。不要写「主播：」，不要写「（停顿）」「（笑）」这类括号说明，不要 markdown、不要 emoji、不要编号。\n'
            + '2. 一行一句，句子短一点，像对着一个人说话。\n'
            + '3. 每次输出 6~10 行。\n'
            + '4. 要放歌时，单独一行写：[song:歌名|歌手]\n'
            + '5. 要音效时，单独一行写：[se:雨声]\n'
            + '6. 要停顿时，单独一行写：[pause:900]（毫秒）\n'
            + '7. 不要重复前面说过的话，顺着往下讲。';
    }

    function lineItem(s) {
        var m;
        if ((m = /^\[song\s*[:：]\s*([^|\]]+)(?:\|\s*([^\]]*))?\]$/i.exec(s)))
            return { t: 'song', name: m[1].trim(), ar: (m[2] || '').trim() };
        if ((m = /^\[se\s*[:：]\s*([^\]]*)\]$/i.exec(s))) return { t: 'se', v: m[1].trim() };
        if ((m = /^\[pause\s*[:：]\s*(\d+)\]$/i.exec(s))) return { t: 'pause', ms: +m[1] };
        var txt = s.replace(/^[-*·•]\s*/, '').replace(/\*\*/g, '').trim();
        if (!txt) return null;
        return { t: 'say', v: txt.slice(0, 500) };
    }

    var queue = [], qdone = true, qid = 0;
    async function produce(signal) {
        var my = ++qid;
        queue = []; qdone = false;
        seg++;
        var recent = feed.filter(function (x) { return x.r === 'dj' || x.r === 'caller'; }).slice(-12)
            .map(function (x) { return (x.r === 'caller' ? '听众：' : '') + x.t; }).join('\n');
        var user = (recent ? '前面已经播过的内容：\n' + recent + '\n\n' : '')
            + '现在接着播第 ' + seg + ' 段。' + (pending ? '\n先回应这张便签：' + pending + '\n回应完再自然往下讲。' : '');
        pending = '';
        var messages = [{ role: 'system', content: buildSys() }, { role: 'user', content: user }];
        var r = await apiFetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API_KEY },
            body: JSON.stringify({ model: API_MODEL, messages: messages, stream: true, temperature: 0.9 }),
            signal: signal
        });
        if (!r.ok) throw await apiFail(r, '写稿');
        var buf = '';
        function flushLine(force) {
            var i;
            while ((i = buf.indexOf('\n')) >= 0) {
                var l = buf.slice(0, i); buf = buf.slice(i + 1);
                var it = lineItem(l.trim());
                if (it) queue.push(it);
            }
            if (force && buf.trim()) { var it2 = lineItem(buf.trim()); if (it2) queue.push(it2); buf = ''; }
        }
        if (!r.body || !r.body.getReader) {
            var j = await apiJson(r), txt = replyTextOf(j) || '';
            buf = txt; flushLine(true); qdone = true; return;
        }
        var reader = r.body.getReader(), dec = new TextDecoder(), sse = '';
        for (; ;) {
            var rr = await reader.read(); if (rr.done) break;
            sse += dec.decode(rr.value, { stream: true });
            var idx;
            while ((idx = sse.indexOf('\n')) >= 0) {
                var line = sse.slice(0, idx).trim(); sse = sse.slice(idx + 1);
                if (line.indexOf('data:') !== 0) continue;
                var pay = line.slice(5).trim(); if (!pay || pay === '[DONE]') continue;
                try {
                    var jj = JSON.parse(pay);
                    var d = contentText(jj.choices && jj.choices[0] && jj.choices[0].delta && jj.choices[0].delta.content);
                    if (d) { buf += d; flushLine(false); }
                } catch (e) { }
            }
            if (my !== qid) return;
        }
        flushLine(true);
        qdone = true;
    }

    async function consume(my) {
        while (true) {
            if (stopFlag || my !== qid) return;
            if (!queue.length) {
                if (qdone) return;
                await sleep(140); continue;
            }
            var it = queue.shift();
            if (it.t === 'say') { pushLine('dj', it.v); await say(it.v); }
            else if (it.t === 'song') { await playSong(it); }
            else if (it.t === 'se') { pushLine('fx', '· ' + it.v + ' ·'); await sleep(900); }
            else if (it.t === 'pause') { await sleep(Math.min(4000, it.ms || 800)); }
        }
    }

    async function onAir() {
        if (!API_KEY) { uiAlert('先去「设置」里填好 API Key，电台才能开口'); return; }
        if (playing) { offAir(); return; }
        playing = true; stopFlag = false; seg = 0;
        var my = ++gen;
        renderBar();
        pushLine('fx', '— ' + ch.f + ' ' + ch.name + ' · 开台 —');
        while (!stopFlag && my === gen) {
            try {
                await produce();
            } catch (e) {
                if (stopFlag) break;
                pushLine('fx', '信号断了：' + ((e && e.message) || e) + '。停一会儿再试。');
                await sleep(3200);
                if (stopFlag) break;
                continue;
            }
            if (stopFlag || my !== gen) break;
            await consume(qid);
            if (stopFlag || my !== gen) break;
            await sleep(1100);
        }
        if (my === gen) { playing = false; renderBar(); }
    }
    function offAir() {
        stopFlag = true; gen++; qid++;
        playing = false;
        stopSound();
        pushLine('fx', '— 晚安，明天这个时间还在 —');
        renderBar();
    }

    // ---------- 插话 ----------
    function interject() {
        var inp = $('rdInput'); if (!inp) return;
        var t = (inp.value || '').trim(); if (!t) return;
        inp.value = '';
        pushLine('caller', t.slice(0, 120));
        pending = t.slice(0, 120);
        if (!playing) { onAir(); return; }
        stopSound();
        qid++; queue = []; qdone = true;   // 打断当前这条，让它先回应
    }

    // ---------- 界面 ----------
    function renderDial() {
        var d = $('rdDial'); if (!d) return;
        d.innerHTML = CH.map(function (c) {
            return '<button type="button" data-ch="' + c.id + '"' + (c.id === ch.id ? ' class="on"' : '') + '>'
                + '<b>' + c.f + '</b><small>' + esc(c.name) + '</small></button>';
        }).join('');
    }
    function renderBar() {
        var b = $('rdPlay'); if (!b) return;
        b.textContent = playing ? '关台' : '开台';
        b.classList.toggle('on', playing);
        var f = $('rdFreq'); if (f) f.textContent = ch.f;
        var s = $('rdSub'); if (s) s.textContent = ch.sub;
        var w = $('rdWave'); if (w) w.classList.toggle('live', playing);
        var t = $('rdTitle'); if (t) t.textContent = '深夜电台';
    }
    function switchCh(id) {
        var n = ch;
        CH.forEach(function (c) { if (c.id === id) n = c; });
        if (n.id === ch.id) return;
        ch = n;
        try { store.setItem(KEY_CH, ch.id); } catch (e) { }
        if (playing) offAir();
        clearFeed(); seg = 0; pending = '';
        renderDial(); renderBar();
        pushLine('fx', '调到 ' + ch.f + ' ' + ch.name);
    }

    function showEp(force) {
        var box2 = $('rdFeed'), pn = $('rdEpPane');
        if (!pn) {
            pn = document.createElement('div'); pn.id = 'rdEpPane'; pn.className = 'rd-ep hidden';
            $('rdBody').appendChild(pn);
        }
        var on = typeof force === 'boolean' ? force : pn.classList.contains('hidden');
        pn.classList.toggle('hidden', !on);
        if (box2) box2.style.visibility = on ? 'hidden' : '';
        if (!on) return;
        loadEp();
        pn.innerHTML = '<div class="rd-ep-h"><b>上一场</b><button type="button" id="rdEpClose">收起</button></div>'
            + (savedEp.length
                ? savedEp.map(function (x) {
                    return '<p class="rd-ep-l' + (x.r === 'caller' ? ' c' : '') + '">' + (x.r === 'song' ? '♪ ' : '') + esc(x.t) + '</p>';
                }).join('')
                : '<p class="rd-ep-empty">还没有存下来的节目。开台播一会儿，这里就会留下今晚的痕迹。</p>');
        var cl = $('rdEpClose'); if (cl) cl.onclick = function () { showEp(false); };
    }

    function bind() {
        var d = $('rdDial');
        if (d && !d._b) {
            d._b = 1;
            d.addEventListener('click', function (e) {
                var b = e.target.closest && e.target.closest('[data-ch]');
                if (b) switchCh(b.dataset.ch);
            });
        }
        var p = $('rdPlay');
        if (p && !p._b) { p._b = 1; p.addEventListener('click', onAir); }
        var inp = $('rdInput'), sd = $('rdSend');
        if (sd && !sd._b) { sd._b = 1; sd.addEventListener('click', interject); }
        if (inp && !inp._b) {
            inp._b = 1;
            inp.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); interject(); }
            });
        }
        var ep = $('rdEpBtn');
        if (ep && !ep._b) { ep._b = 1; ep.addEventListener('click', function () { showEp(); }); }
    }

    window.RADIO = {
        enter: function () {
            loadCh();
            bind(); renderDial(); renderBar();
            if (!feed.length) pushLine('fx', '把音量调小一点。这里是 ' + ch.f + ' ' + ch.name + '。');
            setTimeout(scrollBottom, 40);
        },
        stop: function () { if (playing) offAir(); }
    };

    loadCh(); loadEp();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { bind(); renderDial(); renderBar(); });
    else setTimeout(function () { bind(); renderDial(); renderBar(); }, 80);
})();
