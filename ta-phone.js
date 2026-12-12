/* ta-phone.js —— 桌面 App「查手机」
 * 把 TA 的手机整台搬进来：锁屏 → 桌面 → 22 个 App，每个 App 里都是 TA 手机里本来就有的东西。
 * 内容由 AI 按角色人设生成一次并保存在角色身上（life.taPhone），再打开不会变；过期或点「换一批」才重新生成。
 * 只读展示，不改动原有「查岗 / 偷看」的任何机制。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => escapeHtml(String(s == null ? '' : s));
    const pad = (n) => String(n).padStart(2, '0');
    const cid = () => getActiveCharId();
    const who = () => (typeof activeCharName === 'function' ? activeCharName() : '') || 'TA';

    // ───────── 图标 ─────────
    const ICON = {
        phone: '<path d="M6.5 4.5h3l1.6 4-2 1.4a11.5 11.5 0 0 0 5 5l1.4-2 4 1.6v3a2 2 0 0 1-2.2 2A16.8 16.8 0 0 1 4.5 6.7 2 2 0 0 1 6.5 4.5z"/>',
        msg: '<path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H11l-4 3.5V15A2 2 0 0 1 5 13z"/><path d="M9.2 9.6h.01M12 9.6h.01M14.8 9.6h.01" stroke-width="2.6"/>',
        wechat: '<path d="M9.5 5C5.9 5 3 7.4 3 10.4c0 1.7.9 3.2 2.4 4.2L4.8 17l2.6-1.3c.7.2 1.4.3 2.1.3"/><path d="M14.6 9c3.1 0 5.6 2 5.6 4.6 0 1.5-.8 2.8-2 3.7l.5 2-2.3-1.1c-.6.2-1.2.2-1.8.2-3.1 0-5.6-2-5.6-4.7S11.5 9 14.6 9z"/>',
        photos: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17l4.5-4.5 3.4 3.4 2.6-2.6 4.5 4.4"/>',
        browser: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
        shop: '<path d="M6 8.5h12l-1 10.5H7z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
        food: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M8 4c-.8 1 .8 2 0 3.2M12 4c-.8 1 .8 2 0 3.2M16 4c-.8 1 .8 2 0 3.2"/><path d="M3 21h18"/>',
        wallet: '<rect x="3" y="6" width="18" height="12.5" rx="2.5"/><path d="M3 10h18M16.5 14.5h.01" stroke-width="2.4"/>',
        weibo: '<path d="M12 19c-4 0-7-2-7-4.7 0-2.7 3-4.7 7-4.7s7 2 7 4.7c0 2.7-3 4.7-7 4.7z"/><path d="M16.5 7.5c1.5 0 2.7 1.2 2.7 2.7"/><path d="M9 14.6c.6-.8 1.8-1.2 2.7-.9"/>',
        douyin: '<path d="M14 4v9.2a3.6 3.6 0 1 1-3-3.5"/><path d="M14 4c.4 2.4 1.9 3.9 4.2 4.1"/>',
        bili: '<rect x="3.5" y="7" width="17" height="12" rx="3"/><path d="M12 7V4M8 10.5l3 2-3 2M16 10.5v4"/>',
        xhs: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9h8M8 13h5M8 17h3"/>',
        douban: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M7.5 9.5h9M7.5 15.5h9M7.5 9.5v6M16.5 9.5v6"/>',
        steam: '<rect x="2.5" y="7" width="19" height="11" rx="4"/><path d="M7 12.5h3M8.5 11v3"/><circle cx="16" cy="11.5" r=".9"/><circle cx="18" cy="14" r=".9"/>',
        mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
        music: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.6"/><circle cx="16.5" cy="16" r="2.6"/>',
        notes: '<path d="M6 4h8l4 4v12H6z"/><path d="M14 4v4h4M9 12h6M9 16h6"/>',
        book: '<path d="M4 6.5C4 5.7 4.7 5 5.5 5H10a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4z"/><path d="M20 6.5c0-.8-.7-1.5-1.5-1.5H14a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>',
        screen: '<path d="M4 20V11M9.5 20V5M15 20v-6M20.5 20V8"/>',
        health: '<path d="M12 20s-7-4.3-7-9.7A4 4 0 0 1 12 7.6a4 4 0 0 1 7 2.7C19 15.7 12 20 12 20z"/>',
        cal: '<rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3.5v3M16 3.5v3"/><path d="M8 14h2M14 14h2M8 17.5h2M14 17.5h2"/>',
        settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18"/>'
    };
    const svg = (k) => '<svg viewBox="0 0 24 24">' + (ICON[k] || ICON.msg) + '</svg>';

    const APPS = [
        { k: 'phone', n: '电话', a: '#7ceb9c', b: '#26b45a' },
        { k: 'msg', n: '信息', a: '#8fd9ff', b: '#2f8ff0' },
        { k: 'wechat', n: '微信', a: '#96e884', b: '#1fa832' },
        { k: 'photos', n: '相册', a: '#ffd98a', b: '#f2994a' },
        { k: 'browser', n: '浏览器', a: '#b4d8ff', b: '#4a7cf0' },
        { k: 'shop', n: '购物', a: '#ffb6cd', b: '#e8457a' },
        { k: 'food', n: '外卖', a: '#ffd99a', b: '#ff8a3d' },
        { k: 'wallet', n: '钱包', a: '#c0aeff', b: '#6d5bd0' },
        { k: 'weibo', n: '微博', a: '#ffbe8a', b: '#f5564b' },
        { k: 'douyin', n: '抖音', a: '#8ef0e2', b: '#20202e' },
        { k: 'bili', n: 'B站', a: '#ffc6dd', b: '#ff6699' },
        { k: 'xhs', n: '小红书', a: '#ffb9b9', b: '#ff2442' },
        { k: 'douban', n: '豆瓣', a: '#baf2c5', b: '#2fa14b' },
        { k: 'steam', n: 'Steam', a: '#aecbff', b: '#1b2838' },
        { k: 'mail', n: '邮箱', a: '#a8dbff', b: '#2f7de0' },
        { k: 'music', n: '音乐', a: '#ffb8d8', b: '#d24b8a' },
        { k: 'notes', n: '备忘录', a: '#ffecae', b: '#f2c94c' },
        { k: 'book', n: '阅读', a: '#dccaff', b: '#7b5bd6' },
        { k: 'screen', n: '屏幕时间', a: '#cfd7ea', b: '#5b6685' },
        { k: 'health', n: '健康', a: '#ffcaca', b: '#f25c5c' },
        { k: 'cal', n: '日历', a: '#ffdede', b: '#e85a5a' },
        { k: 'settings', n: '设置', a: '#d5dbe8', b: '#7c879c' }
    ];
    const DOCK = ['phone', 'wechat', 'photos', 'music'];

    // ───────── 生成规格 ─────────
    const PRE = '【生成任务】下面是你自己手机里本来就存在的一份内容。你只是把它原样创作出来，并没有在看它，也不需要关心有没有人在看。\n要求：像手机里真实存在的东西，符合你的性格、职业、作息和近期生活；不要对任何「看的人」说话，不要提到被查看；里面出现的人不要是我。\n';
    const JSON_ONLY = '\n只输出 JSON，不要任何解释：';
    const SPEC = {
        phone: { ask: '通话记录最近 6 条（对方是别人、快递、客服、同事之类，不要是我）', sch: '{"items":[{"name":"对方","dir":"in或out或miss","time":"MM-DD HH:mm","dur":"通话时长，未接留空"}]}', pick: (o) => o.items },
        msg: { ask: '短信收件箱最近 6 个对话（每个 2~4 条，来自快递、银行、运营商、朋友、房东/同事等，内容日常真实；可以有验证码短信但要打码成「******」）', sch: '{"threads":[{"name":"对方或服务名","time":"MM-DD HH:mm","unread":0,"msgs":[{"from":"them或self","text":"内容"}]}]}', pick: (o) => o.threads },
        wechat: { ask: '微信里和 5 个别人（朋友/同事/家人，不是我）的聊天，每个对话 4~6 条，内容是你们的日常', sch: '{"threads":[{"name":"对方称呼","time":"HH:mm","unread":0,"msgs":[{"from":"them或self","text":"内容"}]}]}', pick: (o) => o.threads },
        photos: { ask: '相册里最近的 7 张照片（生活碎片：通勤、吃饭、猫、天空、桌面、自拍都要有）', sch: '{"items":[{"scene":"画面描述40字内","place":"拍摄地点","time":"MM-DD HH:mm","note":"你当时的心情15字内"}]}', pick: (o) => o.items },
        browser: { ask: '浏览器里最近的 15 条搜索或浏览记录（按时间从新到旧，跨今天/昨天/前天，生活化、符合你的兴趣和近况；偶尔可以自然出现和我有关的内容），另外还有 3 条已删除的搜索记录（不太想被人看到的小心思或小尴尬，但要健康无害）', sch: '{"items":[{"q":"搜索词或网页标题","day":"今天或昨天或前天","time":"HH:mm"}],"deleted":[{"q":"已删除的搜索词","day":"今天或昨天或前天","time":"HH:mm"}]}', pick: (o) => o },
        shop: { ask: '购物 app 里最近 7 笔订单（日用品、衣服、书、数码配件之类，价格真实，有已签收/待发货/退款中）', sch: '{"items":[{"shop":"店铺","item":"商品","price":99,"status":"已签收或待发货或退款中","time":"MM-DD HH:mm"}]}', pick: (o) => o.items },
        food: { ask: '外卖 app 里最近 7 笔订单（早餐、咖啡、加班晚饭、夜宵都要有，价格真实，含配送费）', sch: '{"items":[{"shop":"店名","item":"吃了什么","price":28,"status":"已送达或配送中","time":"MM-DD HH:mm"}]}', pick: (o) => o.items },
        wallet: { ask: '钱包 app 首页（余额、本月支出、最近 8 笔收支，房租/工资/外卖/打车/会员都要有）', sch: '{"balance":1234.5,"monthOut":2345.6,"items":[{"title":"项目","amount":36.5,"dir":"out或in","time":"MM-DD HH:mm"}]}', pick: (o) => o },
        weibo: { ask: '微博最近 5 条动态（转发的、吐槽的、深夜emo的都要有，每条不超过80字，符合你的性格；点赞评论数真实感）', sch: '{"items":[{"text":"正文","time":"MM-DD HH:mm","likes":12,"comments":3,"reposts":1}]}', pick: (o) => o.items },
        douyin: { ask: '抖音最近刷过的 8 个视频（标题像真的抖音标题，作者是普通账号，有猫、美食、搞笑、情感、知识类）', sch: '{"items":[{"title":"视频标题","author":"@作者","likes":"1.2w","time":"MM-DD HH:mm"}]}', pick: (o) => o.items },
        bili: { ask: 'B站最近看过的 8 个视频（番剧、游戏、知识区、生活区都要有，UP主名字要像真的）', sch: '{"items":[{"title":"视频标题","up":"UP主","dur":"12:30","progress":"看到一半或已看完","time":"MM-DD HH:mm"}]}', pick: (o) => o.items },
        xhs: { ask: '小红书最近刷到的 6 篇笔记 + 你自己发过的 1 篇（美妆/穿搭/探店/学习/情绪都要有）', sch: '{"items":[{"title":"标题","author":"作者","likes":"3.4k","text":"正文60字内","mine":false,"time":"MM-DD HH:mm"}]}', pick: (o) => o.items },
        douban: { ask: '豆瓣里最近标记的 6 部作品（书/电影/音乐都要有，评分和短评要像真的）', sch: '{"items":[{"title":"名称","type":"书或电影或音乐","rating":4,"comment":"短评60字内","time":"MM-DD HH:mm"}]}', pick: (o) => o.items },
        steam: { ask: 'Steam 游戏库（总时长、最近在玩的 6 个游戏、时长和最后游玩时间要合理）', sch: '{"hours":1284,"games":[{"name":"游戏名","hours":236,"last":"今天或昨天或上周","ach":"成就进度，可留空"}]}', pick: (o) => o },
        mail: { ask: '邮箱收件箱最近 7 封邮件（工作/账单/订阅/学校/平台通知，发件人是真实感的机构名）', sch: '{"items":[{"from":"发件人","subject":"主题","preview":"摘要40字内","time":"MM-DD HH:mm","unread":0}]}', pick: (o) => o.items },
        music: { ask: '音乐 app 里正在听的歌，以及最近播放的 7 首（要是真实存在的歌）', sch: '{"now":"歌名 - 歌手","items":[{"song":"歌名","artist":"歌手"}]}', pick: (o) => o },
        notes: { ask: '备忘录里的 5 条备忘（待办、随手记、心情碎碎念、购物清单；不要写给任何人看）', sch: '{"items":[{"title":"标题8字内","text":"内容80字内","time":"MM-DD HH:mm"}]}', pick: (o) => o.items },
        book: { ask: '阅读 app 里正在读的书，以及最近读过的 5 本（书要真实存在）', sch: '{"now":{"title":"书名","author":"作者","progress":42,"line":"划线的句子或读后感，40字内"},"items":[{"title":"书名","author":"作者","progress":100,"note":"20字内感受"}]}', pick: (o) => o },
        screen: { ask: '屏幕使用时间页面（今天的数据，要符合你的作息、职业和性格：熬夜党就让最晚在线时间很晚，工作忙就让办公类 app 占比高；hours 是 24 个数字，每个是该小时使用的分钟数 0~60，要和作息吻合；各 app 分钟数加起来约等于 total）', sch: '{"total":总分钟数,"pickups":拿起手机次数,"latest":"最晚在线时间HH:mm","apps":[{"name":"app名","min":分钟数}],"hours":[24个数字],"note":"一句话点评你今天的手机使用，20字内"}', pick: (o) => o },
        cal: { ask: '日历里接下来 6 个日程（会议、约饭、复诊、还款、上课、健身等，未来 1~10 天内，时间是具体日期）', sch: '{"items":[{"date":"MM-DD","time":"HH:mm","title":"日程","place":"地点或备注"}]}', pick: (o) => o.items }
    };
    const LLM = Object.keys(SPEC);

    // ───────── 存取 ─────────
    function seed(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; }
    function hueOf(s) { return Math.floor(seed(s)() * 360); }
    const TTL = { screen: 2 * 36e5, health: 36e5 };
    const TTL_DEF = 8 * 36e5;
    function boxOf(k) { const c = getChar(cid()); if (!c) return null; const L = lifeOf(c); return (L.taPhone || {})[k] || null; }
    function saveBox(k, data) { lifeUpdate(cid(), (L) => { L.taPhone = L.taPhone || {}; L.taPhone[k] = { ts: Date.now(), data: data }; }); }

    async function getData(k) {
        const sv = boxOf(k);
        if (sv && sv.data && Date.now() - (sv.ts || 0) < (TTL[k] || TTL_DEF)) return sv.data;
        const c = getChar(cid()); if (!c) throw new Error('先在通讯录里创建并选择一个角色');
        if (k === 'health') {
            const d = new Date(), r = seed(cid() + todayStr() + who()), frac = (d.getHours() * 60 + d.getMinutes()) / 1440;
            const data = { steps: Math.round(frac * 8600 + r() * 2200), sleep: (6 + r() * 2.2).toFixed(1), cal: Math.round(frac * 430 + r() * 90), hr: 62 + Math.floor(r() * 18), water: Math.min(8, Math.round(frac * 7 + r() * 2)), screen: Math.round(frac * 320) };
            saveBox(k, data); return data;
        }
        if (k === 'settings') {
            const r = seed(cid() + who() + 'set');
            const models = ['iPhone 15', 'iPhone 14 Pro', 'iPhone 13', 'iPhone 16 Pro', 'iPhone SE'];
            const carriers = ['中国移动', '中国联通', '中国电信'];
            const data = {
                model: models[Math.floor(r() * models.length)],
                sys: 'iOS 18.' + Math.floor(r() * 5) + ' · 系统已是最新',
                storage: (128 + Math.floor(r() * 3) * 128) + 'GB · 已用 ' + (40 + Math.floor(r() * 55)) + '%',
                battery: 32 + Math.floor(r() * 62) + '% · 电池健康 ' + (84 + Math.floor(r() * 12)) + '%',
                carrier: carriers[Math.floor(r() * carriers.length)],
                phone: '1' + (3 + Math.floor(r() * 6)) + '****' + (1000 + Math.floor(r() * 8999)),
                wifi: 'HOME-' + String(Math.floor(r() * 9000) + 1000)
            };
            saveBox(k, data); return data;
        }
        if (!(typeof API_KEY !== 'undefined' && API_KEY)) throw new Error('TA 手机里的内容要由 AI 生成：先到「设置」里填好 API Key，再回来点开');
        const sp = SPEC[k];
        const txt = await callPersona(cid(), PRE + '当前时间：' + timeContext() + '（内容里的时间要和此刻相符，不要晚于现在）\n内容：' + sp.ask + JSON_ONLY + sp.sch, 1.0);
        const o = parseJSONLoose(txt);
        const picked = o ? sp.pick(o) : null;
        if (!picked || (Array.isArray(picked) && !picked.length)) throw new Error('这次没生成出来，点右上角「换一批」再试');
        saveBox(k, o); return o;
    }
    async function refresh(k) {
        const c = getChar(cid()); if (!c) return;
        busy = true; render();
        try { lifeUpdate(cid(), (L) => { if (L.taPhone) delete L.taPhone[k]; }); await getData(k); err = ''; }
        catch (e) { err = e.message || '出错了'; }
        busy = false; if (page === k) render();
    }

    // ───────── 状态 ─────────
    let page = null, sub = null, unlocked = false, busy = false, err = '';
    try {
        if (allApps.indexOf('taPhone') < 0) allApps.push('taPhone');
        GLYPH.taPhone = ICON.phone;
    } catch (e) { }

    // ───────── 外壳 ─────────
    function ensure() {
        if ($('taPhoneApp')) return;
        const el = document.createElement('div'); el.id = 'taPhoneApp'; el.className = 'app-screen hidden';
        el.innerHTML = '<div class="app-header"><button id="tpBack">‹ 返回</button><span>查手机</span><button class="hdr-btn" id="tpLock">锁屏</button></div><div class="tp-root" id="tpRoot"></div>';
        ($('callScreen') ? $('callScreen').parentElement : document.body).appendChild(el);
        $('tpBack').onclick = back;
        $('tpLock').onclick = () => { unlocked = false; page = null; sub = null; render(); };
        if (window.mountCharBar) mountCharBar('taPhoneApp', () => { page = null; sub = null; unlocked = false; render(); });
        new MutationObserver(() => { if (!el.classList.contains('hidden')) render(); }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }
    function back() {
        ensure();
        if (sub) { sub = null; render(); return; }
        if (page) { page = null; render(); return; }
        if (unlocked) { unlocked = false; render(); return; }
        if (typeof goHome === 'function') goHome();
    }
    window.TaPhone = { open: () => { ensure(); page = null; sub = null; unlocked = false; openApp('taPhone'); } };

    function statusBar(c) {
        const d = new Date(), r = seed(c.id + todayStr());
        const bat = 30 + Math.floor(r() * 60);
        return '<div class="tp-status"><span>' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '</span>' +
            '<span class="tp-sig"><i style="height:4px"></i><i style="height:6px"></i><i style="height:8px"></i><i style="height:10px;opacity:.4"></i><em style="font-style:normal;font-size:10.5px;margin-left:5px">5G</em></span>' +
            '<span class="tp-bat">' + bat + '%<u><i style="width:' + bat + '%"></i></u></span></div>';
    }
    function render() {
        ensure(); const root = $('tpRoot'); if (!root) return;
        const c = getChar(cid());
        root.style.setProperty('--h', c ? hueOf(c.name) : 330);
        let h = statusBar(c || { id: 'x' });
        if (!c) { root.innerHTML = h + '<div class="tp-empty" style="color:#fff;opacity:.8">先去通讯录创建并选择一个角色吧</div>'; return; }
        if (!unlocked) h += lockHTML(c);
        else h += homeHTML(c);
        if (page) h += sheetHTML(c);
        root.innerHTML = h;
        bind(c);
    }

    function lockHTML(c) {
        const d = new Date(), wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
        let wx = null; try { wx = typeof getWeather === 'function' ? getWeather() : null; } catch (e) { }
        const wtxt = wx ? esc(wx.name) + ' ' + wx.temp + '°' : '今天也要好好的';
        return '<div class="tp-lock" id="tpUnlock">' +
            '<div class="tp-lock-time">' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '</div>' +
            '<div class="tp-lock-date">' + (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + wd + ' · ' + wtxt + '</div>' +
            '<div class="tp-lock-card"><span class="av">' + charAvatarInner(c) + '</span><div><b>' + esc(c.name) + ' 的手机</b><p>没有锁屏密码 · 轻点解锁</p></div></div>' +
            '<div class="tp-lock-hint">轻点屏幕</div></div>';
    }

    function appBtn(a) {
        const b = badgeOf(a.k);
        return '<button class="tp-app" data-k="' + a.k + '"><i style="--a:' + a.a + ';--b:' + a.b + '">' + svg(a.k) + '</i>' +
            (b ? '<em class="badge">' + b + '</em>' : '') + '<span>' + esc(a.n) + '</span></button>';
    }
    function badgeOf(k) {
        const sv = boxOf(k); if (!sv || !sv.data) return 0;
        try {
            if (k === 'msg' || k === 'wechat') return (sv.data.threads || []).filter(t => +t.unread > 0).length;
            if (k === 'mail') return (sv.data.items || []).filter(x => +x.unread > 0).length;
            if (k === 'phone') return (sv.data.items || []).filter(x => x.dir === 'miss').length;
        } catch (e) { }
        return 0;
    }
    function homeHTML(c) {
        const p0 = APPS.slice(0, 16), p1 = APPS.slice(16);
        let wx = null; try { wx = typeof getWeather === 'function' ? getWeather() : null; } catch (e) { }
        const widget = '<div class="tp-widget"><small>' + esc(c.name) + ' 的手机</small><b>' + (wx ? esc(wx.name) + ' ' + wx.temp + '°' : '今天过得怎么样') + '</b><small>' + (typeof timeSlot === 'function' ? esc(timeSlot().hint) : '') + '</small></div>';
        return '<div class="tp-home"><div class="tp-pages" id="tpPages">' +
            '<div class="tp-page"><div class="tp-grid">' + widget + p0.map(appBtn).join('') + '</div></div>' +
            '<div class="tp-page"><div class="tp-grid">' + p1.map(appBtn).join('') + '</div><div class="tp-tip">点开任意一个 App 就能看到里面的东西</div></div>' +
            '</div><div class="tp-dots" id="tpDots"><u class="on" data-p="0"></u><u data-p="1"></u></div>' +
            '<div class="tp-dock">' + DOCK.map(k => appBtn(APPS.find(a => a.k === k))).join('') + '</div></div>';
    }

    // ───────── App 面板 ─────────
    function appMeta(k) { return APPS.find(a => a.k === k) || { n: k }; }
    function sheetHTML(c) {
        const a = appMeta(page), sv = boxOf(page);
        let body;
        if (busy) body = '<div class="tp-load"><div class="spin"></div>重新生成中…</div>';
        else if (err) body = '<div class="tp-empty">' + esc(err) + '</div>';
        else if (!sv || !sv.data) body = '<div class="tp-load"><div class="spin"></div>打开中…</div>';
        else body = (sub && sub.k === page) ? subHTML(page, sv.data) : viewHTML(page, sv.data);
        const canRef = LLM.indexOf(page) >= 0;
        return '<div class="tp-sheet"><div class="tp-sh"><button id="tpSB">‹ 返回</button><b>' + esc(sub && sub.k === page ? (sub.title || a.n) : a.n) + '</b>' +
            (canRef ? '<em class="tp-ref" id="tpRef">换一批</em>' : '<em></em>') + '</div><div class="tp-sb" id="tpSBd">' + body + '</div></div>';
    }

    // ── 各 App 页面 ──
    function viewHTML(k, d) {
        try {
            if (k === 'phone') return vPhone(d);
            if (k === 'msg' || k === 'wechat') return vThreads(d);
            if (k === 'photos') return vPhotos(d);
            if (k === 'browser') return vBrowser(d);
            if (k === 'shop') return vOrders(d, '购物');
            if (k === 'food') return vOrders(d, '外卖');
            if (k === 'wallet') return vWallet(d);
            if (k === 'weibo') return vWeibo(d);
            if (k === 'douyin') return vDouyin(d);
            if (k === 'bili') return vBili(d);
            if (k === 'xhs') return vXhs(d);
            if (k === 'douban') return vDouban(d);
            if (k === 'steam') return vSteam(d);
            if (k === 'mail') return vMail(d);
            if (k === 'music') return vMusic(d);
            if (k === 'notes') return vNotes(d);
            if (k === 'book') return vReading(d);
            if (k === 'screen') return vScreen(d);
            if (k === 'health') return vHealth(d);
            if (k === 'cal') return vCal(d);
            if (k === 'settings') return vSettings(d);
        } catch (e) { return '<div class="tp-empty">这页内容有点问题：' + esc(e.message || e) + '</div>'; }
        return '<div class="tp-empty">还没有这一页</div>';
    }
    function subHTML(k, d) {
        try {
            if (sub.kind === 'thread') {
                const t = (d.threads || [])[sub.i];
                if (!t) return '<div class="tp-empty">这个对话不见了</div>';
                return '<div class="tp-thread"><div class="tp-th"><b>' + esc(t.name) + '</b><span>' + esc(t.time || '') + '</span></div><div class="tp-bubblebox">' +
                    (t.msgs || []).map(m => bub(m)).join('') + '</div></div>';
            }
            if (sub.kind === 'photo') {
                const it = (d.items || [])[sub.i]; if (!it) return '<div class="tp-empty">这张照片不见了</div>';
                return '<div class="tp-ph big"><span>' + esc(it.scene) + '</span><i>' + esc(it.place || '') + ' · ' + esc(it.time || '') + '</i></div>' +
                    '<p class="tp-tip" style="color:#7c6a8c">' + esc(it.note || '') + '</p>';
            }
            if (sub.kind === 'browser') {
                const list = sub.del ? (d.deleted || []) : (d.items || []).filter(x => x.day === sub.day);
                return '<div class="tp-list">' + list.map(rowBrowser).join('') + '</div>' + (sub.del ? '<p class="tp-tip">这些是 TA 删掉的搜索记录</p>' : '');
            }
        } catch (e) { }
        return '<div class="tp-empty">没有内容</div>';
    }
    function bub(m) {
        const self = m.from === 'self'; const t = String(m.text == null ? '' : m.text).replace(/^\[语音\]/, '[语音] ');
        return '<div class="tp-bub' + (self ? ' self' : '') + '">' + esc(t) + '</div>';
    }
    function vPhone(d) {
        const items = d.items || [];
        const ip = (dir) => '<i class="' + (dir === 'miss' ? 'plain' : '') + '" style="background:' + (dir === 'miss' ? '#f6d5da' : dir === 'out' ? '#e3dcf5' : '#d8f0e2') + ';color:' + (dir === 'miss' ? '#c65b6c' : '#5a4a66') + '">' + (dir === 'miss' ? '↘' : dir === 'out' ? '↗' : '↙') + '</i>';
        return '<div class="tp-list">' + (items.length ? items.map(x => {
            const dir = x.dir === 'miss' || x.dir === 'missed' ? 'miss' : x.dir === 'out' ? 'out' : 'in';
            return '<div class="tp-row">' + ip(dir) + '<div><b>' + esc(x.name) + '</b><p>' + esc(x.time || '') + (x.dur ? ' · ' + esc(x.dur) : '') + '</p></div>' + (dir === 'miss' ? '<em>未接</em>' : '<small>›</small>') + '</div>';
        }).join('') : '<div class="tp-empty">没有通话记录</div>') + '</div><div class="tp-tip">最近的通话都在这里</div>';
    }
    function vThreads(d) {
        const arr = d.threads || [];
        if (!arr.length) return '<div class="tp-empty">没有对话</div>';
        return arr.map((t, i) => '<div class="tp-thread" data-th="' + i + '"><div class="tp-th">' +
            '<i style="width:28px;height:28px;border-radius:50%;background:hsl(var(--h) 52% 82%);color:#4a3a44;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:11.5px;font-weight:700">' + esc(String(t.name || '?').slice(0, 1)) + '</i>' +
            '<b>' + esc(t.name) + '</b><span>' + esc(t.time || '') + '</span></div><div class="tp-bubblebox">' +
            (t.msgs || []).slice(-3).map(bub).join('') + '</div>' + (+t.unread > 0 ? '<div style="text-align:right;margin-top:4px"><span class="tp-tag">' + t.unread + ' 条未读</span></div>' : '') + '</div>').join('');
    }
    function vPhotos(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">相册里还没有照片</div>';
        return '<div class="tp-photos">' + items.map((it, i) => '<button class="tp-ph" data-ph="' + i + '"><span>' + esc(it.scene) + '</span><i>' + esc(it.time || '') + '</i></button>').join('') + '</div><div class="tp-tip">点一张看大图和当时的心情</div>';
    }
    function rowBrowser(x) { return '<div class="tp-row"><i class="plain">' + esc(String(x.q || '?').slice(0, 1)) + '</i><div><b>' + esc(x.q) + '</b><p>' + esc((x.day || '') + ' ' + (x.time || '')) + '</p></div><small>›</small></div>'; }
    function vBrowser(d) {
        const items = d.items || [], days = {};
        items.forEach(x => { const k = x.day || '今天'; (days[k] = days[k] || []).push(x); });
        let h = Object.keys(days).map(day => '<div style="margin-bottom:12px"><p class="section-title" style="margin:0 2px 6px;color:#9a8fa6">' + esc(day) + '</p><div class="tp-list">' + days[day].map(rowBrowser).join('') + '</div></div>').join('');
        if (!h) h = '<div class="tp-empty">没有浏览记录</div>';
        if ((d.deleted || []).length) h += '<button class="tp-btn" data-del="1" style="width:100%;border:none;border-radius:14px;padding:11px;background:#fff;color:#c65b8c;font:inherit;font-size:12.5px;cursor:pointer;margin-top:4px">看看 TA 删掉的 ' + d.deleted.length + ' 条搜索记录</button>';
        return h;
    }
    function vOrders(d, kind) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">还没有订单</div>';
        return '<div class="tp-list" style="padding:0 12px">' + items.map(x => '<div class="tp-order"><div class="oi">' + esc(String(x.shop || '?').slice(0, 2)) + '</div><div><b>' + esc(x.shop || '') + '</b><small>' + esc(x.item || '') + ' · ' + esc(x.time || '') + '</small></div>' + (x.status ? '<span class="tp-tag" style="align-self:center">' + esc(x.status) + '</span>' : '') + '<em>¥' + esc(x.price) + '</em></div>').join('') + '</div><div class="tp-tip">' + kind + '订单里的东西，都是 TA 自己买的</div>';
    }
    function vWallet(d) {
        return '<div class="tp-balance"><small>零钱余额</small><b>¥' + esc(Number(d.balance || 0).toFixed(2)) + '</b><p>本月支出 ¥' + esc(Number(d.monthOut || 0).toFixed(2)) + '</p></div>' +
            '<div class="tp-list" style="padding:0 12px">' + (d.items || []).map(x => {
                const out = x.dir !== 'in';
                return '<div class="tp-money"><div><b style="font-weight:500;font-size:13.5px">' + esc(x.title) + '</b><small>' + esc(x.time || '') + '</small></div><em class="' + (out ? 'out' : 'in') + '">' + (out ? '-' : '+') + '¥' + esc(Number(x.amount || 0).toFixed(2)) + '</em></div>';
            }).join('') + '</div><div class="tp-tip">这是 TA 的钱包账目</div>';
    }
    function vWeibo(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">最近没发微博</div>';
        return items.map(x => '<div class="tp-card"><div class="who"><i>' + esc(who().slice(0, 1)) + '</i><b>' + esc(who()) + '</b><small>' + esc(x.time || '') + '</small></div><p>' + esc(x.text) + '</p>' +
            '<div class="meta"><span>♡ ' + esc(x.likes || 0) + '</span><span>💬 ' + esc(x.comments || 0) + '</span><span>⇄ ' + esc(x.reposts || 0) + '</span></div></div>').join('');
    }
    function vDouyin(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">没有浏览记录</div>';
        return '<div class="tp-list" style="padding:0 10px">' + items.map(x => '<div class="tp-vid"><div class="thumb">▶</div><div><b>' + esc(x.title) + '</b><small>' + esc(x.author || '') + ' · ♡ ' + esc(x.likes || '') + ' · ' + esc(x.time || '') + '</small></div></div>').join('') + '</div>';
    }
    function vBili(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">没有观看记录</div>';
        return '<div class="tp-list" style="padding:0 10px">' + items.map(x => '<div class="tp-vid"><div class="thumb">' + esc(x.dur || '') + '</div><div><b>' + esc(x.title) + '</b><small>' + esc(x.up || '') + ' · ' + esc(x.progress || '') + ' · ' + esc(x.time || '') + '</small></div></div>').join('') + '</div>';
    }
    function vXhs(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">还没有笔记</div>';
        return '<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px">' + items.map(x => '<div class="tp-card" style="margin:0;padding:8px"><div class="tp-img" style="height:82px;margin:0 0 6px;font-size:11px">' + esc(String(x.title || '').slice(0, 12)) + '</div><b style="font-size:12.5px;line-height:1.4;display:block">' + esc(x.title) + '</b><small style="font-size:10.5px;color:#9a8fa6">' + esc(x.author || '') + (x.mine ? ' · 我' : '') + '</small><div style="font-size:10.5px;color:#c65b8c;margin-top:3px">♡ ' + esc(x.likes || 0) + '</div></div>').join('') + '</div>' + '<p class="tp-tip">小红书里的收藏和刷到的笔记</p>';
    }
    function vDouban(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">还没有标记</div>';
        return items.map(x => {
            const n = Math.max(0, Math.min(5, Math.round(+x.rating || 0)));
            return '<div class="tp-card"><h4>' + esc(x.title) + ' <span class="tp-tag">' + esc(x.type || '') + '</span></h4><div class="tp-stars">' + '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n) + ' <span style="color:#a39aae;font-size:10.5px">' + esc(x.time || '') + '</span></div><p style="margin-top:6px">' + esc(x.comment || '') + '</p></div>';
        }).join('');
    }
    function vSteam(d) {
        return '<div class="tp-kv"><div><b>' + esc(d.hours || 0) + '</b><small>总时长（小时）</small></div><div><b>' + (d.games || []).length + '</b><small>最近在玩</small></div></div>' +
            '<div class="tp-list" style="padding:0 12px">' + (d.games || []).map(x => '<div class="tp-row"><i class="plain" style="background:#dfe6f2;color:#3a4a63">' + esc(String(x.name || '?').slice(0, 1)) + '</i><div><b>' + esc(x.name) + '</b><p>' + esc(x.last || '') + (x.ach ? ' · ' + esc(x.ach) : '') + '</p></div><small>' + esc(x.hours || 0) + ' h</small></div>').join('') + '</div>';
    }
    function vMail(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">收件箱空空的</div>';
        return '<div class="tp-list" style="padding:0 12px">' + items.map(x => '<div class="tp-row"><i class="plain" style="background:#e6eefb;color:#3d5f96">' + esc(String(x.from || '?').slice(0, 1)) + '</i><div><b>' + esc(x.subject) + '</b><p>' + esc(x.from) + ' · ' + esc(x.preview || '') + '</p></div><small>' + esc(x.time || '') + '</small>' + (+x.unread > 0 ? '<u></u>' : '') + '</div>').join('') + '</div>';
    }
    function vMusic(d) {
        const items = d.items || [];
        return '<div class="tp-now"><div class="tp-disc"></div><div><b>' + esc(d.now || '没有在听') + '</b><small>正在播放 · TA 的歌单</small><div class="tp-prog"><u style="width:62%"></u></div></div></div>' +
            '<div class="tp-list" style="padding:0 12px">' + items.map(x => '<div class="tp-row" data-song="' + esc(x.song + ' ' + x.artist) + '"><i class="plain" style="background:#f7d9e6;color:#a33a68">♪</i><div><b>' + esc(x.song) + '</b><p>' + esc(x.artist) + '</p></div><small>▷</small></div>').join('') + '</div>' +
            '<p class="tp-tip">点一首，用你手机里的「音乐」App 播出来</p>';
    }
    function vNotes(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">备忘录是空的</div>';
        return items.map(x => '<div class="tp-card"><h4>' + esc(x.title) + '</h4><p>' + esc(x.text) + '</p><div class="meta"><span>' + esc(x.time || '') + '</span></div></div>').join('');
    }
    function vReading(d) {
        const now = d.now || {}, items = d.items || [];
        const p = Math.max(0, Math.min(100, +now.progress || 0));
        return '<div class="tp-card"><div class="who"><i>读</i><b>' + esc(now.title || '还没开始读') + '</b><small>' + esc(now.author || '') + '</small></div>' +
            (now.line ? '<p style="color:#7c6a8c">「' + esc(now.line) + '」</p>' : '') +
            '<div class="tp-prog"><u style="width:' + p + '%"></u></div><small style="font-size:10.5px;color:#9a8fa6">已读 ' + p + '%</small></div>' +
            '<div class="tp-list" style="padding:0 12px">' + items.map(x => '<div class="tp-row"><i class="plain" style="background:#e9e1fb;color:#6b52b8">书</i><div><b>' + esc(x.title) + '</b><p>' + esc(x.author) + ' · ' + esc(x.note || '') + '</p></div><small>' + Math.round(+x.progress || 0) + '%</small></div>').join('') + '</div>';
    }
    function vScreen(d) {
        const hours = (d.hours && d.hours.length === 24) ? d.hours : new Array(24).fill(0);
        const p = Math.min(100, Math.round((+d.total || 0) / 720 * 100));
        return '<div class="tp-ring" style="--p:' + p + '"><b>' + esc(d.total || 0) + '</b><small>分钟 · 今天</small></div>' +
            '<div class="tp-kv"><div><b>' + esc(d.pickups || 0) + '</b><small>拿起手机</small></div><div><b>' + esc(d.latest || '') + '</b><small>最晚在线</small></div></div>' +
            '<div class="tp-bars">' + hours.map(v => '<i style="height:' + Math.max(2, (+v / 60) * 100) + '%"></i>').join('') + '</div><div class="tp-axis"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>' +
            (d.apps || []).map(a => '<div class="tp-appbar"><span>' + esc(a.name) + '</span><i><u style="width:' + Math.min(100, (+a.min / Math.max(1, +d.total)) * 100) + '%"></u></i><small>' + esc(a.min) + 'm</small></div>').join('') +
            (d.note ? '<p class="tp-tip">' + esc(d.note) + '</p>' : '');
    }
    function vHealth(d) {
        const steps = +d.steps || 0, p = Math.min(100, Math.round(steps / 10000 * 100));
        return '<div class="tp-ring" style="--p:' + p + '"><b>' + steps + '</b><small>步 · 今天</small></div>' +
            '<div class="tp-kv"><div><b>' + esc(d.sleep) + ' h</b><small>昨晚睡眠</small></div><div><b>' + esc(d.hr) + '</b><small>静息心率</small></div>' +
            '<div><b>' + esc(d.cal) + '</b><small>活动千卡</small></div><div><b>' + esc(d.water) + ' 杯</b><small>喝水</small></div></div>' +
            '<p class="tp-tip">TA 今天的身体数据</p>';
    }
    function vCal(d) {
        const items = d.items || [];
        if (!items.length) return '<div class="tp-empty">接下来没有日程</div>';
        return '<div class="tp-list" style="padding:0 12px">' + items.map(x => {
            const p = String(x.date || '').split('-');
            return '<div class="tp-cal"><div class="tp-date"><b>' + esc(p[1] || '--') + '/' + esc(p[2] || '--') + '</b><small>' + esc(x.time || '') + '</small></div><div><b>' + esc(x.title) + '</b><small>' + esc(x.place || '') + '</small></div></div>';
        }).join('') + '</div>';
    }
    function vSettings(d) {
        const rows = [['型号名称', d.model], ['系统版本', d.sys], ['存储', d.storage], ['电池', d.battery], ['运营商', d.carrier], ['本机号码', d.phone], ['Wi-Fi', d.wifi]];
        return '<div class="tp-list" style="padding:0 14px">' + rows.map(r => '<div class="tp-kvline"><span>' + esc(r[0]) + '</span><b>' + esc(r[1] || '') + '</b></div>').join('') + '</div><p class="tp-tip">这台手机的基本信息</p>';
    }

    // ───────── 绑定 ─────────
    function bind(c) {
        const root = $('tpRoot'); if (!root) return;
        const lk = $('tpUnlock'); if (lk) lk.onclick = () => { unlocked = true; render(); };
        root.querySelectorAll('.tp-app[data-k]').forEach(b => b.onclick = () => {
            const k = b.dataset.k; if (!k) return;
            page = k; sub = null; err = ''; render();
            getData(k).then(() => { if (page === k) render(); }).catch(e => { if (page === k) { err = e.message || '打不开'; render(); } });
        });
        // 分页
        const pages = $('tpPages'), dots = root.querySelectorAll('#tpDots u');
        let idx = 0;
        const go = (i) => { idx = Math.max(0, Math.min(dots.length - 1, i)); if (pages) pages.style.transform = 'translateX(' + (-idx * 100) + '%)'; dots.forEach((d, j) => d.classList.toggle('on', j === idx)); };
        dots.forEach(d => d.onclick = () => go(+d.dataset.p));
        if (pages) {
            let sx = 0, sy = 0, on = false;
            pages.addEventListener('touchstart', (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = true; }, { passive: true });
            pages.addEventListener('touchend', (e) => {
                if (!on) return; on = false; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
                if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) go(idx + (dx < 0 ? 1 : -1));
            }, { passive: true });
        }
        // 面板
        const sb = $('tpSB'); if (sb) sb.onclick = () => { if (sub) { sub = null; render(); } else { page = null; render(); } };
        const rf = $('tpRef'); if (rf) rf.onclick = () => { if (!busy) refresh(page); };
        const bd = $('tpSBd'); if (!bd) return;
        bd.querySelectorAll('[data-th]').forEach(el => el.onclick = () => {
            const sv = boxOf(page); if (!sv) return;
            const t = (sv.data.threads || [])[+el.dataset.th]; sub = { k: page, kind: 'thread', i: +el.dataset.th, title: t ? t.name : '' }; render();
        });
        bd.querySelectorAll('[data-ph]').forEach(el => el.onclick = () => { sub = { k: page, kind: 'photo', i: +el.dataset.ph, title: '相册' }; render(); });
        bd.querySelectorAll('[data-del]').forEach(el => el.onclick = () => { sub = { k: page, kind: 'browser', del: 1, title: '已删除' }; render(); });
        bd.querySelectorAll('[data-song]').forEach(el => el.onclick = () => {
            const q = el.dataset.song; page = null; render();
            if (window.MusicApp && window.MusicApp.search) window.MusicApp.search(q);
            else uiAlert('音乐 App 还没准备好', 1800);
        });
    }
})();
