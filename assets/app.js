(() => {
  'use strict';

  /**
   * 假資料開關：
   * 'auto' -> 本機（localhost / 127.0.0.1 / file://）自動使用假資料；部署到 EC2 ALB 自動改打 PHP API
   * true   -> 強制假資料
   * false  -> 強制走真實 PHP + RDS + S3 後端
   */
  const USE_MOCK = 'auto';

  /**
   * 預設活動海報設定區（依場次代碼 code 對應）
   * - 顯示優先順序：後台 S3 上傳海報（Presigned URL） > 下方預設海報 > 純文字占位框
   * - DEMO-UAT06 刻意設為 null，保留給現場示範時從 upload.html 上傳至私有 S3
   */
  const DEFAULT_POSTERS = {
    'DEMO-UAT06': null,
    'CONCERT-2026': 'assets/posters/concert-2026.svg',
    'CLOUD-SUMMIT': 'assets/posters/cloud-summit.svg',
    'INDIE-NIGHT': 'assets/posters/indie-night.svg',
    'COMEDY-2027': 'assets/posters/comedy-2027.svg',
    'ART-EXPO-2027': 'assets/posters/art-expo-2027.svg',
  };

  /**
   * 各場次搶票彈窗的「座位區域／時段」選項（依場次代碼 code 對應）
   */
  const EVENT_SEAT_ZONES = {
    'DEMO-UAT06': [
      '前排搖滾區（第 1–2 排）',
      '中間視野區（第 3–4 排）',
      '後排自由區（第 5–6 排）',
      '靠走道機動席',
    ],
    'CONCERT-2026': ['搖滾站席 A 區', '搖滾站席 B 區', '看台視野區', '後方一般席'],
    'CLOUD-SUMMIT': ['主廳前排優先區', '一般座席區', '技術交流區'],
    'INDIE-NIGHT': ['舞台前站席區', '吧台旁高腳席', '後方自由席'],
    'COMEDY-2027': ['前排互動區', '中排標準席', '後排自由席'],
    'ART-EXPO-2027': [
      '上午場（10:00–13:00）',
      '下午場（13:00–16:00）',
      '傍晚場（16:00–18:00）',
    ],
  };
  const DEFAULT_SEAT_ZONES = ['前排優先區', '中間標準區', '一般自由席'];

  /**
   * 各場次搶票彈窗的驗證題設定（依場次代碼 code 對應）
   */
  const EVENT_VERIFICATIONS = {
    'DEMO-UAT06': {
      label: '防黃牛驗證：請輸入「產業科技實務」授課老師姓名',
      placeholder: '請輸入授課老師全名',
      hint: '僅供課堂模擬防黃牛驗證使用，非私密資訊（無須輸入信用卡號、電話或身分證字號）。',
      emptyError: '請輸入「產業科技實務」授課老師姓名後再送出搶票。',
      wrongError: '驗證回答不正確，請重新輸入「產業科技實務」授課老師姓名',
      orderLabel: '驗證（授課老師）',
      numeric: false,
      answers: ['陳鈺方'],
    },
    'CONCERT-2026': {
      label: '防黃牛驗證：1+1=?',
      placeholder: '請輸入數字答案',
      hint: '回答驗證題即可完成確認（無須輸入私密資訊）。',
      emptyError: '請輸入驗證題答案（1+1=?）後再送出搶票。',
      wrongError: '答案不正確，請重新輸入 1+1 的結果',
      orderLabel: '驗證回答',
      numeric: true,
      answers: ['2'],
    },
    'CLOUD-SUMMIT': {
      label: '防黃牛驗證：現在上課的地點?',
      placeholder: '請輸入教室代號（例：A101）',
      hint: '不區分英文大小寫與前後空白（無須輸入私密資訊）。',
      emptyError: '請輸入驗證題答案（現在上課的地點?）後再送出搶票。',
      wrongError: '答案不正確，請重新輸入現在上課的地點',
      orderLabel: '驗證（上課地點）',
      numeric: false,
      answers: ['B505'],
    },
    'INDIE-NIGHT': {
      label: '防黃牛驗證：陳鈺方老師碩士指導教授是誰?',
      placeholder: '請輸入指導教授全名',
      hint: '僅供課堂模擬防黃牛驗證使用，無須輸入私密資訊。',
      emptyError: '請輸入驗證題答案（陳鈺方老師碩士指導教授是誰?）後再送出搶票。',
      wrongError: '答案不正確，請重新輸入陳鈺方老師碩士指導教授姓名',
      orderLabel: '驗證（指導教授）',
      numeric: false,
      answers: ['許佳興'],
    },
    'COMEDY-2027': {
      label: '防黃牛驗證：現在系主任是誰?',
      placeholder: '請輸入系主任全名',
      hint: '僅供課堂模擬防黃牛驗證使用，無須輸入私密資訊。',
      emptyError: '請輸入驗證題答案（現在系主任是誰?）後再送出搶票。',
      wrongError: '答案不正確，請重新輸入現在系主任姓名',
      orderLabel: '驗證（系主任）',
      numeric: false,
      answers: ['游象甫'],
    },
    'ART-EXPO-2027': {
      label: '防黃牛驗證：大學部助教叫甚麼名字?',
      placeholder: '請輸入助教全名',
      hint: '僅供課堂模擬防黃牛驗證使用，無須輸入私密資訊。',
      emptyError: '請輸入驗證題答案（大學部助教叫甚麼名字?）後再送出搶票。',
      wrongError: '答案不正確，請重新輸入大學部助教姓名',
      orderLabel: '驗證（大學部助教）',
      numeric: false,
      answers: ['梁若蘭'],
    },
  };

  const IS_MOCK =
    USE_MOCK === true ||
    (USE_MOCK === 'auto' &&
      (['localhost', '127.0.0.1', ''].includes(window.location.hostname) ||
        window.location.protocol === 'file:'));

  const PAGE = document.body.dataset.page || 'index';
  const MOCK_STORAGE_KEY = 'flashticket_mock_state_v7';
  const ALLOWED_NEXT = ['index.html', 'orders.html', 'upload.html'];

  const MOCK_NODES = [
    { hostname: 'ip-10-0-10-21.ec2.internal', private_ip: '10.0.10.21' },
    { hostname: 'ip-10-0-20-34.ec2.internal', private_ip: '10.0.20.34' },
  ];

  const DEFAULT_MOCK_EVENTS = [
    {
      id: 1,
      code: 'DEMO-UAT06',
      title: '2026 產業科技實務',
      event_time: '2026-12-24 14:30',
      venue: '國立台北教育大學 B505',
      price: 0,
      stock: 4,
      max_per_user: 1,
      is_demo: 1,
      sale_open: 0,
      poster_url: null,
    },
    {
      id: 2,
      code: 'CONCERT-2026',
      title: '年末星光電子音樂節',
      event_time: '2026-12-31 19:00',
      venue: '台北南港展覽館 1 館',
      price: 2200,
      stock: 0,
      max_per_user: 4,
      is_demo: 0,
      sale_open: 1,
      poster_url: null,
    },
    {
      id: 3,
      code: 'CLOUD-SUMMIT',
      title: '2027 AWS 架構實戰年會',
      event_time: '2027-01-18 09:30',
      venue: '台北國際會議中心 TICC',
      price: 1500,
      stock: 50,
      max_per_user: 2,
      is_demo: 0,
      sale_open: 1,
      poster_url: null,
    },
    {
      id: 4,
      code: 'INDIE-NIGHT',
      title: '冬日獨立樂團不插電之夜',
      event_time: '2027-02-06 20:00',
      venue: 'Legacy Taipei',
      price: 980,
      stock: 12,
      max_per_user: 4,
      is_demo: 0,
      sale_open: 1,
      poster_url: null,
    },
    {
      id: 5,
      code: 'COMEDY-2027',
      title: '2027 開春脫口秀之夜',
      event_time: '2027-01-09 19:30',
      venue: '華山1914 烏梅劇院',
      price: 850,
      stock: 0,
      max_per_user: 2,
      is_demo: 0,
      sale_open: 1,
      poster_url: null,
    },
    {
      id: 6,
      code: 'ART-EXPO-2027',
      title: '光影建築當代藝術特展',
      event_time: '2027-02-20 10:00',
      venue: '松山文創園區 1 號倉庫',
      price: 380,
      stock: 4,
      max_per_user: 4,
      is_demo: 0,
      sale_open: 1,
      poster_url: null,
    },
  ];

  const state = {
    user: null,
    csrfToken: '',
    events: [],
    orders: [],
    node: null,
    meLoaded: false,
    pendingBooking: null,
    editingOrderId: null,
  };

  let previewObjectUrl = null;
  let flashTimer = null;

  const $ = (id) => document.getElementById(id);

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeImageUrl(url) {
    if (!url || typeof url !== 'string') return '';
    if (url.startsWith('assets/') && !url.includes('..') && !/[\r\n<>"]/.test(url)) {
      return url;
    }
    if (IS_MOCK && (url.startsWith('blob:') || /^data:image\/(jpeg|png|webp);base64,/.test(url))) {
      return url;
    }
    try {
      const parsed = new URL(url, window.location.href);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch (_) {}
    return '';
  }

  function resolvePoster(code, uploadedUrl) {
    const uploaded = safeImageUrl(uploadedUrl);
    if (uploaded) return { url: uploaded, source: 's3' };
    const preset = Object.prototype.hasOwnProperty.call(DEFAULT_POSTERS, code)
      ? DEFAULT_POSTERS[code]
      : '';
    const fallback = safeImageUrl(preset || '');
    if (fallback) return { url: fallback, source: 'default' };
    return { url: '', source: 'none' };
  }

  function isSaleOpen(evt) {
    return evt && evt.sale_open !== undefined ? Number(evt.sale_open) === 1 : true;
  }

  function getSeatZones(code) {
    return Object.prototype.hasOwnProperty.call(EVENT_SEAT_ZONES, code)
      ? EVENT_SEAT_ZONES[code]
      : DEFAULT_SEAT_ZONES;
  }

  function getEventMaxPerUser(eventId, eventCode) {
    const byId = state.events.find((e) => Number(e.id) === Number(eventId));
    if (byId && Number(byId.max_per_user) > 0) return Number(byId.max_per_user);
    const byCode = state.events.find((e) => e.code === eventCode);
    if (byCode && Number(byCode.max_per_user) > 0) return Number(byCode.max_per_user);
    return 4;
  }

  function getVerificationRule(code, isDemo = 0) {
    if (Object.prototype.hasOwnProperty.call(EVENT_VERIFICATIONS, code)) {
      return EVENT_VERIFICATIONS[code];
    }
    return Number(isDemo) === 1 ? EVENT_VERIFICATIONS['DEMO-UAT06'] : null;
  }

  function normalizeAnswer(val) {
    return String(val || '')
      .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .replace(/[\s\u3000]+/g, '')
      .toLowerCase();
  }

  function getSafeNextPage() {
    const raw = new URLSearchParams(window.location.search).get('next') || 'index.html';
    return ALLOWED_NEXT.includes(raw) ? raw : 'index.html';
  }

  function showFlash(msg, type = 'ok') {
    const el = $('flash');
    if (!el) return;
    el.textContent = msg;
    el.className = `flash ${type === 'err' ? 'flash-err' : type === 'ok' ? 'flash-ok' : ''}`.trim();
    el.classList.remove('hidden');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => el.classList.add('hidden'), 6500);
  }

  document.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.dataset.fallbackCode) return;
      const box = document.createElement('div');
      const isSmall = img.classList.contains('poster-sm');
      box.className = isSmall ? 'poster-sm' : 'poster';
      if (isSmall) {
        box.style.cssText = 'display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:#737373;';
        box.textContent = '無海報';
      } else {
        box.textContent = img.dataset.fallbackCode;
      }
      img.replaceWith(box);
    },
    true
  );

  // ===== Mock Storage =====
  function createDefaultMockDb() {
    return {
      user: null,
      users: [
        { id: 1, name: 'FlashTicket 主辦方', email: 'admin@flashticket.local', role: 'admin' },
      ],
      events: DEFAULT_MOCK_EVENTS.map((e) => ({ ...e })),
      orders: [],
      nodeIdx: 0,
    };
  }

  function loadMockDb() {
    try {
      const raw = sessionStorage.getItem(MOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.events) && Array.isArray(parsed.orders)) {
          return parsed;
        }
      }
    } catch (_) {}
    return createDefaultMockDb();
  }

  function saveMockDb(db) {
    try {
      sessionStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(db));
      return true;
    } catch (_) {
      return false;
    }
  }

  function getMockNode(db) {
    const idx = Number(db.nodeIdx) % MOCK_NODES.length;
    return { ...MOCK_NODES[idx], time_utc: new Date().toISOString() };
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('讀取圖片失敗'));
      reader.readAsDataURL(file);
    });
  }

  async function mockApi(path, options = {}) {
    await new Promise((r) => setTimeout(r, 90));
    const method = (options.method || 'GET').toUpperCase();
    const db = loadMockDb();
    const node = getMockNode(db);
    updateNode(node);

    if (path === 'api/me.php' && method === 'GET') {
      return { user: db.user, csrf_token: 'mock-csrf-token', node };
    }

    if (path === 'api/events.php' && method === 'GET') {
      return { events: db.events.map((e) => ({ ...e })), node };
    }

    if (path === 'api/login.php' && method === 'POST') {
      const email = String(options.json?.email || '').trim().toLowerCase();
      const existing = db.users.find((u) => u.email === email);
      if (existing) {
        db.user = { ...existing };
      } else {
        db.user = {
          id: db.users.length + 1,
          name: email.split('@')[0] || 'member',
          email,
          role: email === 'admin@flashticket.local' ? 'admin' : 'user',
        };
        db.users.push({ ...db.user });
      }
      saveMockDb(db);
      return { user: db.user, csrf_token: 'mock-csrf-token', node };
    }

    if (path === 'api/register.php' && method === 'POST') {
      const name = String(options.json?.name || '').trim();
      const email = String(options.json?.email || '').trim().toLowerCase();
      if (db.users.some((u) => u.email === email)) {
        const err = new Error('此電子郵件已註冊過');
        err.status = 409;
        throw err;
      }
      const user = { id: db.users.length + 1, name, email, role: 'user' };
      db.users.push(user);
      db.user = { ...user };
      saveMockDb(db);
      return { user: db.user, csrf_token: 'mock-csrf-token', node };
    }

    if (path === 'api/logout.php' && method === 'POST') {
      db.user = null;
      saveMockDb(db);
      return { ok: true, node };
    }

    if (path === 'api/orders.php' && method === 'GET') {
      if (!db.user) {
        const err = new Error('請先登入會員');
        err.status = 401;
        throw err;
      }
      const list = db.orders.filter((o) => o.user_id === db.user.id);
      return { orders: list, node };
    }

    if (path === 'api/orders.php' && method === 'POST') {
      if (!db.user) {
        const err = new Error('請先登入會員再進行搶票');
        err.status = 401;
        throw err;
      }
      const eventId = Number(options.json?.event_id);
      const qty = Number(options.json?.qty || 1);
      const seatZone = String(options.json?.seat_zone || '').trim();
      const teacherName = String(options.json?.teacher_name || '').trim();

      if (!seatZone || seatZone.length > 60) {
        const err = new Error('請選擇座位區域（1～60 字）');
        err.status = 400;
        throw err;
      }

      const evt = db.events.find((e) => e.id === eventId);
      if (!evt) {
        const err = new Error('找不到該活動場次');
        err.status = 404;
        throw err;
      }
      if (!isSaleOpen(evt)) {
        const err = new Error('此場次尚未開放搶票，請等待管理員開啟');
        err.status = 409;
        throw err;
      }

      const rule = getVerificationRule(evt.code, evt.is_demo);
      let storedAnswer = '';
      if (rule) {
        if (!teacherName || teacherName.length > 40) {
          const err = new Error(rule.emptyError);
          err.status = 400;
          throw err;
        }
        if (Array.isArray(rule.answers) && rule.answers.length) {
          const allowed = rule.answers.map(normalizeAnswer);
          if (!allowed.includes(normalizeAnswer(teacherName))) {
            const err = new Error(rule.wrongError);
            err.status = 400;
            throw err;
          }
        }
        storedAnswer = teacherName;
      }
      if (evt.stock < qty) {
        const err = new Error(
          evt.stock === 0 ? '手慢了！該場次已售完（庫存 0）' : `庫存不足，目前僅剩 ${evt.stock} 張`
        );
        err.status = 409;
        throw err;
      }
      const bought = db.orders
        .filter((o) => o.user_id === db.user.id && o.event_id === evt.id && o.status === 'CONFIRMED')
        .reduce((acc, o) => acc + Number(o.qty), 0);
      if (bought + qty > evt.max_per_user) {
        const err = new Error(`本場次每位會員最多限購 ${evt.max_per_user} 張（您已購買 ${bought} 張）`);
        err.status = 409;
        throw err;
      }
      evt.stock -= qty;
      const order = {
        id: db.orders.length + 1,
        user_id: db.user.id,
        order_no: `MOCK${Date.now().toString().slice(-8)}`,
        event_id: evt.id,
        event_code: evt.code,
        title: evt.title,
        event_time: evt.event_time,
        venue: evt.venue,
        poster_url: evt.poster_url,
        seat_zone: seatZone,
        teacher_name: storedAnswer,
        qty,
        unit_price: evt.price,
        total_amount: evt.price * qty,
        status: 'CONFIRMED',
        created_at: new Date().toLocaleString('zh-TW', { hour12: false }),
      };
      db.orders.unshift(order);
      saveMockDb(db);
      return { order, remaining_stock: evt.stock, node };
    }

    if (path === 'api/orders.php' && method === 'PATCH') {
      if (!db.user) {
        const err = new Error('請先登入會員');
        err.status = 401;
        throw err;
      }
      const orderId = Number(options.json?.order_id);
      const seatZone = String(options.json?.seat_zone || '').trim();
      const hasQty = options.json?.qty !== undefined && options.json?.qty !== null;
      const nextQty = hasQty ? Number(options.json?.qty) : null;

      if (!orderId || orderId <= 0) {
        const err = new Error('無效的訂單編號');
        err.status = 400;
        throw err;
      }
      if (!seatZone || seatZone.length > 60) {
        const err = new Error('請選擇座位區域（1～60 字）');
        err.status = 400;
        throw err;
      }
      if (hasQty && (!Number.isInteger(nextQty) || nextQty < 1 || nextQty > 4)) {
        const err = new Error('購買張數須為 1～4 張');
        err.status = 400;
        throw err;
      }

      const ord = db.orders.find((o) => o.id === orderId && o.user_id === db.user.id);
      if (!ord) {
        const err = new Error('找不到該筆訂單');
        err.status = 404;
        throw err;
      }
      if (ord.status !== 'CONFIRMED') {
        const err = new Error('已取消的訂單無法修改');
        err.status = 409;
        throw err;
      }

      const evt = db.events.find((e) => e.id === ord.event_id);
      const targetQty = hasQty ? nextQty : Number(ord.qty);
      const diff = targetQty - Number(ord.qty);

      if (diff !== 0 && evt) {
        if (diff > 0) {
          if (evt.stock < diff) {
            const err = new Error(
              evt.stock === 0 ? '手慢了！該場次已售完，無法增加張數' : `庫存不足，僅剩 ${evt.stock} 張可加購`
            );
            err.status = 409;
            throw err;
          }
          const boughtOther = db.orders
            .filter((o) => o.user_id === db.user.id && o.event_id === evt.id && o.id !== ord.id && o.status === 'CONFIRMED')
            .reduce((acc, o) => acc + Number(o.qty), 0);
          if (boughtOther + targetQty > evt.max_per_user) {
            const err = new Error(`本場次每位會員最多限購 ${evt.max_per_user} 張`);
            err.status = 409;
            throw err;
          }
          evt.stock -= diff;
        } else {
          evt.stock += Math.abs(diff);
        }
      }

      ord.seat_zone = seatZone;
      ord.qty = targetQty;
      ord.total_amount = Number(ord.unit_price) * targetQty;
      saveMockDb(db);
      return {
        ok: true,
        order: { ...ord },
        remaining_stock: evt ? evt.stock : 0,
        node,
      };
    }

    if (path === 'api/orders.php' && method === 'DELETE') {
      if (!db.user) {
        const err = new Error('請先登入會員');
        err.status = 401;
        throw err;
      }
      const orderId = Number(options.json?.order_id);
      if (!orderId || orderId <= 0) {
        const err = new Error('無效的訂單編號');
        err.status = 400;
        throw err;
      }
      const ord = db.orders.find((o) => o.id === orderId && o.user_id === db.user.id);
      if (!ord) {
        const err = new Error('找不到該筆訂單');
        err.status = 404;
        throw err;
      }
      if (ord.status !== 'CONFIRMED') {
        const err = new Error('此訂單已經取消過了');
        err.status = 409;
        throw err;
      }

      ord.status = 'CANCELLED';
      const evt = db.events.find((e) => e.id === ord.event_id);
      if (evt) {
        evt.stock += Number(ord.qty);
      }
      saveMockDb(db);
      return {
        ok: true,
        order: { ...ord },
        released_qty: Number(ord.qty),
        remaining_stock: evt ? evt.stock : 0,
        node,
      };
    }

    if (path === 'api/admin/toggle-sale.php' && method === 'POST') {
      if (!db.user || db.user.role !== 'admin') {
        const err = new Error('權限不足，僅限管理員操作');
        err.status = 403;
        throw err;
      }
      const eventId = Number(options.json?.event_id);
      const saleOpen = options.json?.sale_open ? 1 : 0;
      const evt = db.events.find((e) => e.id === eventId);
      if (!evt) {
        const err = new Error('找不到該活動場次');
        err.status = 404;
        throw err;
      }
      evt.sale_open = saleOpen;
      saveMockDb(db);
      return { ok: true, event_id: eventId, sale_open: saleOpen, node };
    }

    if (path === 'api/admin/upload-poster.php' && method === 'POST') {
      if (!db.user || db.user.role !== 'admin') {
        const err = new Error('權限不足，僅限管理員操作');
        err.status = 403;
        throw err;
      }
      const fd = options.body;
      const eventId = Number(fd.get('event_id'));
      const file = fd.get('poster');
      const evt = db.events.find((e) => e.id === eventId);
      if (!evt || !file) throw new Error('請選擇活動場次與圖片');
      if (file.size > 5 * 1024 * 1024) throw new Error('檔案大小不可超過 5MB');
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw new Error('僅允許 JPG / PNG / WebP 圖片');
      }

      let posterUrl = '';
      if (file.size <= 1.2 * 1024 * 1024) {
        posterUrl = await fileToDataUrl(file);
        evt.poster_url = posterUrl;
        db.orders.forEach((o) => {
          if (o.event_id === evt.id) o.poster_url = posterUrl;
        });
        if (!saveMockDb(db)) {
          evt.poster_url = null;
          posterUrl = URL.createObjectURL(file);
          return {
            ok: true,
            poster_url: posterUrl,
            mock_warn: '瀏覽器 sessionStorage 空間已滿，僅能於本頁暫時預覽；部署至 EC2 S3 可完整保存 5MB 圖片。',
            node,
          };
        }
      } else {
        posterUrl = URL.createObjectURL(file);
        return {
          ok: true,
          poster_url: posterUrl,
          mock_warn: '圖片超過 1.2MB，本地假資料模式僅暫時預覽（不跨頁保存）；部署至 EC2 S3 可完整支援 5MB。',
          node,
        };
      }
      return { ok: true, poster_url: posterUrl, node };
    }

    if (path === 'api/admin/reset-demo.php' && method === 'POST') {
      if (!db.user || db.user.role !== 'admin') {
        const err = new Error('權限不足，僅限管理員操作');
        err.status = 403;
        throw err;
      }
      const clearOrders = Boolean(options.json?.clear_orders);
      db.events.forEach((e) => {
        if (e.is_demo) {
          e.stock = 4;
          if (clearOrders) {
            db.orders = db.orders.filter((o) => o.event_id !== e.id);
          }
        }
      });
      saveMockDb(db);
      return { ok: true, node };
    }

    throw new Error(`未知 API：${path}`);
  }

  // ===== Real / Mock Fetch Wrapper =====
  async function apiFetch(path, options = {}) {
    if (IS_MOCK) {
      return mockApi(path, options);
    }

    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    if (state.csrfToken && method !== 'GET') {
      headers.set('X-CSRF-Token', state.csrfToken);
    }
    if (options.json !== undefined) {
      headers.set('Content-Type', 'application/json');
    }

    const resp = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
    });

    let data = {};
    try {
      data = await resp.json();
    } catch (_) {}

    if (data && data.node) updateNode(data.node);
    if (!resp.ok) {
      const err = new Error(data.error || `請求失敗（HTTP ${resp.status}）`);
      err.status = resp.status;
      throw err;
    }
    return data;
  }

  // ===== Shared Chrome: Navbar / Footer / Mock Hint =====
  function closeNavMenu() {
    const nav = $('navbar');
    const toggle = $('nav-toggle');
    if (!nav) return;
    nav.classList.remove('is-open');
    if (toggle) {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', '開啟選單');
    }
  }

  function activeLinkAttr(targetPage) {
    return PAGE === targetPage ? ' class="active"' : '';
  }

  function renderNavbar() {
    const nav = $('navbar');
    if (!nav) return;

    const isAdmin = state.user && state.user.role === 'admin';
    const nextPage = PAGE === 'login' ? 'index.html' : `${PAGE}.html`;
    const rightHtml = state.user
      ? `<span class="nav-user">${escapeHtml(state.user.name)}（${isAdmin ? '管理員' : '會員'}）</span>
         <button type="button" class="btn-ghost" id="logout-btn">登出</button>`
      : `<a href="login.html?next=${encodeURIComponent(nextPage)}" class="btn btn-sm">登入 / 註冊</a>`;

    nav.classList.remove('is-open');
    nav.innerHTML = `
      <div class="nav-top">
        <a href="index.html" class="nav-brand">FLASHTICKET</a>
        <button type="button" class="nav-toggle" id="nav-toggle" aria-label="開啟選單" aria-expanded="false" aria-controls="nav-menu">
          <span></span>
          <span></span>
          <span></span>
        </button>
      </div>
      <div class="nav-menu" id="nav-menu">
        <div class="nav-links">
          <a href="index.html"${activeLinkAttr('index')}>活動場次</a>
          <a href="orders.html"${activeLinkAttr('orders')}>我的訂單</a>
          ${isAdmin ? `<a href="upload.html"${activeLinkAttr('upload')}>管理</a>` : ''}
        </div>
        <div class="nav-right">${rightHtml}</div>
      </div>
    `;

    const toggleBtn = $('nav-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        const opened = nav.classList.toggle('is-open');
        toggleBtn.setAttribute('aria-expanded', String(opened));
        toggleBtn.setAttribute('aria-label', opened ? '關閉選單' : '開啟選單');
      });
    }

    nav.querySelectorAll('.nav-menu a').forEach((link) => {
      link.addEventListener('click', closeNavMenu);
    });

    const logoutBtn = $('logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        closeNavMenu();
        handleLogout();
      });
    }
  }

  document.addEventListener('click', (e) => {
    const nav = $('navbar');
    if (nav && nav.classList.contains('is-open') && !nav.contains(e.target)) {
      closeNavMenu();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeNavMenu();
      closeBookingModal();
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 600) closeNavMenu();
  });

  function renderFooterSkeleton() {
    const footer = $('node-footer');
    if (!footer) return;
    footer.innerHTML = `
      回應節點：<span class="mono" id="node-hostname">偵測中...</span>
      ｜ Private IP：<span class="mono" id="node-ip">偵測中...</span>
      ｜ 更新時間：<span class="mono" id="node-time">--</span>
      <button type="button" class="btn-ghost" id="probe-node-btn">重新偵測</button>
    `;
    $('probe-node-btn').addEventListener('click', async () => {
      try {
        await apiFetch('api/events.php');
        showFlash('已重新偵測目前回應的 EC2 節點。', 'ok');
      } catch (err) {
        showFlash(`偵測節點失敗：${err.message}`, 'err');
      }
    });
  }

  function updateNode(node) {
    if (!node) return;
    state.node = node;
    const h = $('node-hostname');
    const ip = $('node-ip');
    const t = $('node-time');
    if (h) h.textContent = node.hostname || 'unknown';
    if (ip) ip.textContent = node.private_ip || 'unknown';
    if (t) {
      const d = node.time_utc ? new Date(node.time_utc) : new Date();
      t.textContent = d.toLocaleTimeString('zh-TW', { hour12: false });
    }
  }

  function renderMockHint() {
    const box = $('mock-hint');
    if (!box) return;
    if (!IS_MOCK) {
      box.classList.add('hidden');
      return;
    }
    const loginNote =
      PAGE === 'login'
        ? '<br>測試管理員：輸入 <code>admin@flashticket.local</code>（任意 8 碼密碼）即可開啟「管理」；其他 Email 皆為一般會員。'
        : '';
    box.innerHTML = `
      本地預覽模式（<code>USE_MOCK = true</code>）：資料暫存於瀏覽器 <code>sessionStorage</code>，部署到 EC2 ALB 後會自動切換為 PHP + RDS + S3。
      <button type="button" class="btn-ghost" id="mock-switch-node-btn">模擬切換 EC2 節點</button>
      ${loginNote}
    `;
    box.classList.remove('hidden');

    $('mock-switch-node-btn').addEventListener('click', () => {
      const db = loadMockDb();
      db.nodeIdx = (Number(db.nodeIdx) + 1) % MOCK_NODES.length;
      saveMockDb(db);
      const nextNode = getMockNode(db);
      updateNode(nextNode);
      showFlash(`已模擬切換回應節點為 ${nextNode.hostname}（${nextNode.private_ip}）`, 'ok');
    });
  }

  // ===== Booking Modal =====
  function ensureBookingModal() {
    let modal = $('booking-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'booking-modal';
    modal.className = 'modal hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'booking-modal-title');
    modal.innerHTML = `
      <div class="modal-backdrop" id="booking-modal-backdrop"></div>
      <div class="modal-card">
        <div class="modal-head">
          <h3 id="booking-modal-title">確認搶票資訊</h3>
          <button type="button" class="modal-close" id="booking-modal-close" aria-label="關閉">&times;</button>
        </div>

        <div id="booking-summary" class="booking-summary"></div>
        <div id="booking-error" class="modal-error hidden" role="alert"></div>

        <form id="booking-form" novalidate>
          <div class="form-group">
            <label for="booking-seat-zone">選擇座位區域／時段</label>
            <select id="booking-seat-zone" required></select>
          </div>
          <div class="form-group" id="booking-verification-group">
            <label for="booking-teacher-name" id="booking-teacher-label">防黃牛驗證</label>
            <input
              type="text"
              id="booking-teacher-name"
              maxlength="40"
              required
              autocomplete="off"
              placeholder="請輸入驗證回答"
            />
            <p class="field-hint" id="booking-teacher-hint">僅供課堂模擬防機器人驗證使用，無須輸入私密資訊。</p>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-teal" id="booking-cancel-btn">取消</button>
            <button type="submit" class="btn" id="booking-submit-btn">確認送出搶票</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    $('booking-modal-backdrop').addEventListener('click', closeBookingModal);
    $('booking-modal-close').addEventListener('click', closeBookingModal);
    $('booking-cancel-btn').addEventListener('click', closeBookingModal);
    $('booking-form').addEventListener('submit', handleBookingSubmit);
    $('booking-teacher-name').addEventListener('input', () => showBookingError(''));
    return modal;
  }

  function showBookingError(msg) {
    const errEl = $('booking-error');
    if (!errEl) return;
    if (!msg) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
      return;
    }
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  }

  function openBookingModal(evt, qty) {
    const modal = ensureBookingModal();
    state.pendingBooking = { event: evt, qty };

    const total = Number(evt.price) * Number(qty);
    const totalLabel = total === 0 ? '免費體驗' : `NT$ ${total.toLocaleString('zh-TW')}`;
    const summary = $('booking-summary');
    if (summary) {
      summary.innerHTML = `
        <div class="booking-summary-title">${escapeHtml(evt.title)}</div>
        <div class="booking-summary-row">時間：${escapeHtml(evt.event_time)}</div>
        <div class="booking-summary-row">地點：${escapeHtml(evt.venue)}</div>
        <div class="booking-summary-total">
          <span>選擇張數：<strong>${Number(qty)} 張</strong></span>
          <strong>${escapeHtml(totalLabel)}</strong>
        </div>
      `;
    }

    const zoneSelect = $('booking-seat-zone');
    if (zoneSelect) {
      const zones = getSeatZones(evt.code);
      zoneSelect.innerHTML = zones
        .map((z) => `<option value="${escapeHtml(z)}">${escapeHtml(z)}</option>`)
        .join('');
    }

    const rule = getVerificationRule(evt.code, evt.is_demo);
    const verifyGroup = $('booking-verification-group');
    const teacherLabel = $('booking-teacher-label');
    const teacherHint = $('booking-teacher-hint');
    const teacherInput = $('booking-teacher-name');

    if (verifyGroup) verifyGroup.classList.toggle('hidden', !rule);
    if (teacherInput) {
      teacherInput.value = '';
      teacherInput.required = Boolean(rule);
      if (rule) {
        teacherInput.placeholder = rule.placeholder || '請輸入答案';
        teacherInput.setAttribute('inputmode', rule.numeric ? 'numeric' : 'text');
      }
    }
    if (rule && teacherLabel) teacherLabel.textContent = rule.label;
    if (rule && teacherHint) teacherHint.textContent = rule.hint;
    showBookingError('');

    const submitBtn = $('booking-submit-btn');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = '確認送出搶票';
    }

    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
    setTimeout(() => {
      if (rule && teacherInput) teacherInput.focus();
      else if (zoneSelect) zoneSelect.focus();
    }, 30);
  }

  function closeBookingModal() {
    const modal = $('booking-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    document.body.classList.remove('modal-open');
    state.pendingBooking = null;
    showBookingError('');
  }

  async function handleBookingSubmit(e) {
    e.preventDefault();
    const pending = state.pendingBooking;
    if (!pending) return;

    const seatZone = ($('booking-seat-zone')?.value || '').trim();
    const teacherName = ($('booking-teacher-name')?.value || '').trim();

    if (!seatZone) {
      showBookingError('請選擇座位區域／時段。');
      $('booking-seat-zone')?.focus();
      return;
    }
    const rule = getVerificationRule(pending.event.code, pending.event.is_demo);
    if (rule && !teacherName) {
      showBookingError(rule.emptyError);
      $('booking-teacher-name')?.focus();
      return;
    }

    const submitBtn = $('booking-submit-btn');
    const cancelBtn = $('booking-cancel-btn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '搶票送出中...';
    }
    if (cancelBtn) cancelBtn.disabled = true;
    showBookingError('');

    try {
      if (!state.csrfToken) await loadMe();
      const data = await apiFetch('api/orders.php', {
        method: 'POST',
        json: {
          event_id: Number(pending.event.id),
          qty: Number(pending.qty),
          seat_zone: seatZone,
          teacher_name: rule ? teacherName : '',
        },
      });
      closeBookingModal();
      showFlash(
        `搶票成功！訂單編號 ${data.order.order_no}｜區域：${data.order.seat_zone}｜剩餘 ${data.remaining_stock} 張。可至「我的訂單」查看。`,
        'ok'
      );
      await loadEventsForIndex();
    } catch (err) {
      if (err.status === 401) {
        closeBookingModal();
        window.location.href = 'login.html?next=index.html';
        return;
      }
      if (err.status === 400) {
        showBookingError(err.message);
        const teacherInput = $('booking-teacher-name');
        if (teacherInput && !err.message.includes('座位區域')) {
          teacherInput.focus();
          teacherInput.select();
        }
      } else {
        closeBookingModal();
        showFlash(err.message, 'err');
        await loadEventsForIndex();
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = '確認送出搶票';
      }
      if (cancelBtn) cancelBtn.disabled = false;
    }
  }

  // ===== Shared Data Loaders =====
  async function loadMe() {
    try {
      const data = await apiFetch('api/me.php');
      state.user = data.user || null;
      if (data.csrf_token) state.csrfToken = data.csrf_token;
      state.meLoaded = true;
      renderNavbar();
    } catch (err) {
      state.meLoaded = true;
      renderNavbar();
      showFlash(`讀取登入狀態失敗：${err.message}`, 'err');
    }
  }

  async function handleLogout() {
    try {
      if (!state.csrfToken) await loadMe();
      await apiFetch('api/logout.php', { method: 'POST', json: {} });
      state.user = null;
      state.orders = [];
      state.csrfToken = '';
      closeBookingModal();
      await loadMe();
      if (PAGE === 'orders') renderOrdersView();
      if (PAGE === 'upload') renderUploadAccess();
      if (PAGE === 'login') renderLoginState();
      showFlash('已安全登出並清除 RDS Session。', 'ok');
    } catch (err) {
      showFlash(`登出失敗：${err.message}`, 'err');
    }
  }

  // ===== Page 1: index.html =====
  function renderEventsGrid() {
    const grid = $('events-grid');
    if (!grid) return;
    if (!state.events.length) {
      grid.innerHTML = '<div class="card"><div class="card-body"><p class="meta">目前沒有開放中的活動場次。</p></div></div>';
      return;
    }

    grid.innerHTML = state.events
      .map((evt) => {
        const stock = Number(evt.stock);
        const saleOpen = isSaleOpen(evt);
        const soldOut = stock <= 0;
        const canBuy = saleOpen && !soldOut;
        const low = !soldOut && stock <= 5;
        const badgeCls = !saleOpen
          ? 'badge badge-warn'
          : soldOut
            ? 'badge badge-soldout'
            : low
              ? 'badge badge-warn'
              : 'badge badge-ok';
        const badgeText = !saleOpen ? '尚未開放搶票' : soldOut ? '已售完' : `剩餘 ${stock} 張`;
        const btnText = !saleOpen ? '尚未開放搶票' : soldOut ? '已售完' : '立即搶票';
        const maxSelectable = Math.max(1, Math.min(Number(evt.max_per_user) || 1, stock || 1));
        const poster = resolvePoster(evt.code, evt.poster_url);
        const posterHtml = poster.url
          ? `<img src="${escapeHtml(poster.url)}" alt="${escapeHtml(evt.title)}" class="poster" loading="lazy" data-fallback-code="${escapeHtml(evt.code || 'EVENT')}" />`
          : `<div class="poster">${escapeHtml(evt.code || 'EVENT')}</div>`;
        const priceLabel = Number(evt.price) === 0 ? '免費體驗' : `NT$ ${Number(evt.price).toLocaleString('zh-TW')}`;
        const demoBadge = evt.is_demo ? '<span class="badge">UAT-06 現場 Demo</span>' : '';
        const optionsHtml = Array.from({ length: maxSelectable }, (_, i) => i + 1)
          .map((n) => `<option value="${n}">${n} 張</option>`)
          .join('');

        return `
          <article class="card">
            ${posterHtml}
            <div class="card-body">
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <span class="${badgeCls}" style="white-space:nowrap;">${escapeHtml(badgeText)}</span>
                ${demoBadge}
              </div>
              <h3 style="margin-top:4px;">${escapeHtml(evt.title)}</h3>
              <div class="meta">時間：${escapeHtml(evt.event_time)}</div>
              <div class="meta">地點：${escapeHtml(evt.venue)}</div>
              <div class="meta">票價：<strong>${escapeHtml(priceLabel)}</strong> ｜ 每人限購 ${Number(evt.max_per_user)} 張</div>
              <div style="margin-top:auto;padding-top:12px;display:flex;flex-direction:column;gap:8px;">
                <div class="form-group" style="margin-bottom:0;">
                  <select data-qty-for="${Number(evt.id)}" aria-label="選擇張數" ${!canBuy ? 'disabled' : ''}>
                    ${optionsHtml}
                  </select>
                </div>
                <button
                  type="button"
                  class="btn btn-full buy-btn"
                  style="white-space:nowrap;"
                  data-event-id="${Number(evt.id)}"
                  ${!canBuy ? 'disabled' : ''}
                >
                  ${escapeHtml(btnText)}
                </button>
              </div>
            </div>
          </article>`;
      })
      .join('');
  }

  async function loadEventsForIndex() {
    try {
      const data = await apiFetch('api/events.php');
      state.events = data.events || [];
      renderEventsGrid();
    } catch (err) {
      const grid = $('events-grid');
      if (grid) {
        grid.innerHTML = `<div class="card"><div class="card-body"><p class="meta">載入活動失敗：${escapeHtml(err.message)}</p></div></div>`;
      }
    }
  }

  function initIndexPage() {
    const grid = $('events-grid');
    const refreshBtn = $('refresh-events-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', loadEventsForIndex);
    }

    if (grid) {
      grid.addEventListener('click', async (e) => {
        const btn = e.target.closest('.buy-btn');
        if (!btn) return;
        if (!state.meLoaded) await loadMe();
        if (!state.user) {
          window.location.href = 'login.html?next=index.html';
          return;
        }

        const eventId = Number(btn.dataset.eventId);
        const evt = state.events.find((x) => Number(x.id) === eventId);
        if (!evt || !isSaleOpen(evt)) {
          showFlash('此場次尚未開放搶票，請等待管理員開啟。', 'err');
          await loadEventsForIndex();
          return;
        }
        if (Number(evt.stock) <= 0) {
          showFlash('該場次目前已售完，請重新整理庫存。', 'err');
          await loadEventsForIndex();
          return;
        }

        const select = grid.querySelector(`[data-qty-for="${eventId}"]`);
        const qty = Number(select ? select.value : 1);
        openBookingModal(evt, qty);
      });
    }

    Promise.all([loadEventsForIndex(), loadMe()]);
  }

  // ===== Page 2: login.html =====
  function renderLoginState() {
    const box = $('logged-in-box');
    const title = $('logged-in-title');
    if (!box) return;
    if (state.user) {
      const roleLabel = state.user.role === 'admin' ? '管理員' : '會員';
      if (title) title.textContent = `目前已登入：${state.user.name}（${roleLabel}）`;
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }

  function initLoginPage() {
    const loginForm = $('login-form');
    const regForm = $('register-form');
    const nextPage = getSafeNextPage();

    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('login-btn');
        btn.disabled = true;
        try {
          if (!state.csrfToken) await loadMe();
          const data = await apiFetch('api/login.php', {
            method: 'POST',
            json: {
              email: $('login-email').value.trim(),
              password: $('login-password').value,
            },
          });
          state.user = data.user;
          if (data.csrf_token) state.csrfToken = data.csrf_token;
          renderNavbar();
          renderLoginState();
          showFlash(`登入成功！歡迎 ${state.user.name}，即將跳轉...`, 'ok');
          setTimeout(() => {
            window.location.href = nextPage;
          }, 450);
        } catch (err) {
          showFlash(err.message, 'err');
        } finally {
          btn.disabled = false;
        }
      });
    }

    if (regForm) {
      regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('register-btn');
        btn.disabled = true;
        try {
          if (!state.csrfToken) await loadMe();
          const data = await apiFetch('api/register.php', {
            method: 'POST',
            json: {
              name: $('reg-name').value.trim(),
              email: $('reg-email').value.trim(),
              password: $('reg-password').value,
            },
          });
          state.user = data.user;
          if (data.csrf_token) state.csrfToken = data.csrf_token;
          renderNavbar();
          renderLoginState();
          showFlash(`註冊成功！歡迎 ${state.user.name}，即將跳轉...`, 'ok');
          setTimeout(() => {
            window.location.href = nextPage;
          }, 450);
        } catch (err) {
          showFlash(err.message, 'err');
        } finally {
          btn.disabled = false;
        }
      });
    }

    loadMe().then(renderLoginState);
  }

  // ===== Page 3: orders.html =====
  function renderOrdersView() {
    const area = $('orders-area');
    if (!area) return;

    if (!state.user) {
      area.innerHTML = `
        <div class="card">
          <div class="card-body">
            <h3>尚未登入</h3>
            <p class="meta">請先登入會員，即可查詢您的訂單編號、場次資訊與海報紀錄。</p>
            <div style="margin-top:8px;">
              <a href="login.html?next=orders.html" class="btn">前往登入</a>
            </div>
          </div>
        </div>`;
      return;
    }

    if (!state.orders.length) {
      area.innerHTML = `
        <div class="card">
          <div class="card-body">
            <h3>目前尚無訂單</h3>
            <p class="meta">去「活動場次」挑選一場試試看吧。</p>
            <div style="margin-top:8px;">
              <a href="index.html" class="btn">瀏覽活動場次</a>
            </div>
          </div>
        </div>`;
      return;
    }

    const rowsHtml = state.orders
      .map((o) => {
        const poster = resolvePoster(o.event_code, o.poster_url);
        const thumb = poster.url
          ? `<img src="${escapeHtml(poster.url)}" alt="${escapeHtml(o.title)}" class="poster-sm" data-fallback-code="${escapeHtml(o.event_code || 'TICKET')}" />`
          : `<div class="poster-sm" style="display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:#737373;">無海報</div>`;
        const amountLabel =
          Number(o.total_amount) === 0
            ? '免費'
            : `NT$ ${Number(o.total_amount).toLocaleString('zh-TW')}`;
        const seatText = o.seat_zone ? escapeHtml(o.seat_zone) : '一般自由席';
        const rule = getVerificationRule(o.event_code, o.event_code === 'DEMO-UAT06' ? 1 : 0);
        const answerLabel = rule && rule.orderLabel ? rule.orderLabel : '驗證回答';
        const teacherHtml = o.teacher_name
          ? `<div class="meta">${escapeHtml(answerLabel)}：${escapeHtml(o.teacher_name)}</div>`
          : '';
        const isConfirmed = o.status === 'CONFIRMED';
        const statusBadge = isConfirmed
          ? `<span class="badge badge-ok">${escapeHtml(o.status)}</span>`
          : `<span class="badge badge-soldout">已取消（已釋票）</span>`;
        const actionsHtml = isConfirmed
          ? `<div style="display:flex;flex-direction:column;gap:6px;min-width:104px;">
               <button type="button" class="btn btn-sm download-ticket-btn" data-order-id="${Number(o.id)}">下載票券</button>
               <button type="button" class="btn btn-sm edit-order-btn" data-order-id="${Number(o.id)}">修改購票</button>
               <button type="button" class="btn btn-teal btn-sm cancel-order-btn" data-order-id="${Number(o.id)}">取消釋票</button>
             </div>`
          : `<span class="meta">票券已釋出</span>`;
        return `
          <tr>
            <td>${thumb}</td>
            <td class="mono">${escapeHtml(o.order_no)}</td>
            <td>
              <strong>${escapeHtml(o.title)}</strong>
              <div class="meta">${escapeHtml(o.event_time)} ｜ ${escapeHtml(o.venue)}</div>
            </td>
            <td>
              <div><strong>${seatText}</strong></div>
              ${teacherHtml}
            </td>
            <td>${Number(o.qty)} 張</td>
            <td>${escapeHtml(amountLabel)}</td>
            <td>${statusBadge}</td>
            <td class="meta mono">${escapeHtml(o.created_at)}</td>
            <td>${actionsHtml}</td>
          </tr>`;
      })
      .join('');

    area.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>海報</th>
              <th>訂單編號</th>
              <th>場次 / 時間 / 地點</th>
              <th>座位區域 / 驗證回答</th>
              <th>張數</th>
              <th>金額</th>
              <th>狀態</th>
              <th>下單時間</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
  }

  function buildTicketHtml(order) {
    const poster = resolvePoster(order.event_code, order.poster_url);
    const amountLabel =
      Number(order.total_amount) === 0
        ? '免費體驗'
        : `NT$ ${Number(order.total_amount).toLocaleString('zh-TW')}`;
    const seatText = order.seat_zone ? escapeHtml(order.seat_zone) : '一般自由席';
    const rule = getVerificationRule(order.event_code, order.event_code === 'DEMO-UAT06' ? 1 : 0);
    const answerLabel = rule && rule.orderLabel ? rule.orderLabel : '驗證回答';
    const holderName = state.user && state.user.name ? escapeHtml(state.user.name) : '已登記會員';
    const posterBlock = poster.url
      ? `<img src="${escapeHtml(poster.url)}" alt="${escapeHtml(order.title)}" style="width:100%;max-height:220px;object-fit:cover;border:1px solid #111;margin-bottom:16px;" />`
      : '';
    const verifyRow = order.teacher_name
      ? `<div class="row"><span>${escapeHtml(answerLabel)}</span><strong>${escapeHtml(order.teacher_name)}</strong></div>`
      : '';

    return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <title>電子票券｜${escapeHtml(order.order_no)}</title>
  <style>
    body { font-family: "Noto Sans TC", "PingFang TC", monospace, sans-serif; background: #f5f5f5; margin: 0; padding: 32px 16px; color: #111; }
    .ticket { max-width: 680px; margin: 0 auto; background: #fff; border: 2px solid #111; padding: 28px; box-sizing: border-box; }
    .top { display: flex; justify-content: space-between; border-bottom: 1px solid #111; padding-bottom: 12px; margin-bottom: 18px; font-size: 13px; letter-spacing: 0.08em; }
    h1 { margin: 0 0 6px; font-size: 26px; }
    .code { font-family: monospace; color: #555; margin-bottom: 16px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px; border-top: 1px dashed #111; border-bottom: 1px dashed #111; padding: 16px 0; margin: 16px 0; }
    .row { display: flex; flex-direction: column; gap: 4px; }
    .row span { font-size: 12px; color: #555; }
    .row strong { font-size: 16px; }
    .foot { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #555; }
    .print-btn { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; cursor: pointer; font-size: 13px; }
    @media print { body { background: #fff; padding: 0; } .print-btn { display: none; } }
  </style>
</head>
<body>
  <div class="ticket">
    <div class="top">
      <span>FLASHTICKET // E-TICKET</span>
      <span>STATUS: ${escapeHtml(order.status || 'CONFIRMED')}</span>
    </div>
    ${posterBlock}
    <h1>${escapeHtml(order.title)}</h1>
    <div class="code">訂單編號：${escapeHtml(order.order_no)} ｜ 場次代碼：${escapeHtml(order.event_code || '')}</div>
    <div class="grid">
      <div class="row"><span>持票人</span><strong>${holderName}</strong></div>
      <div class="row"><span>張數／金額</span><strong>${Number(order.qty)} 張（${escapeHtml(amountLabel)}）</strong></div>
      <div class="row"><span>演出／活動時間</span><strong>${escapeHtml(order.event_time)}</strong></div>
      <div class="row"><span>地點</span><strong>${escapeHtml(order.venue)}</strong></div>
      <div class="row"><span>座位區域／時段</span><strong>${seatText}</strong></div>
      <div class="row"><span>下單時間</span><strong>${escapeHtml(order.created_at || '')}</strong></div>
      ${verifyRow}
    </div>
    <div class="foot">
      <span>請於入場時出示本電子票券與訂單編號核對</span>
      <button class="print-btn" onclick="window.print()">列印／另存 PDF</button>
    </div>
  </div>
</body>
</html>`;
  }

  function downloadOrderTicket(order) {
    if (!order || order.status !== 'CONFIRMED') {
      showFlash('僅已確認的訂單可下載電子票券。', 'err');
      return;
    }
    const html = buildTicketHtml(order);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FlashTicket-${String(order.order_no || 'ticket')}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showFlash(`已下載電子票券 ${order.order_no}（內容與訂單一致）。`, 'ok');
  }

  async function loadOrders() {
    if (!state.user) {
      state.orders = [];
      renderOrdersView();
      return;
    }
    try {
      const data = await apiFetch('api/orders.php');
      state.orders = data.orders || [];
      renderOrdersView();
    } catch (err) {
      if (err.status === 401) {
        state.user = null;
        renderNavbar();
      }
      renderOrdersView();
      showFlash(err.message, 'err');
    }
  }

  function ensureEditOrderModal() {
    let modal = $('edit-order-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'edit-order-modal';
    modal.className = 'modal hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal-backdrop" id="edit-order-backdrop"></div>
      <div class="modal-card">
        <div class="modal-head">
          <h3>修改購票資訊</h3>
          <button type="button" class="modal-close" id="edit-order-close" aria-label="關閉">&times;</button>
        </div>
        <div id="edit-order-summary" class="booking-summary"></div>
        <div id="edit-order-error" class="modal-error hidden" role="alert"></div>
        <form id="edit-order-form">
          <div class="form-group">
            <label for="edit-order-zone">更換座位區域／時段</label>
            <select id="edit-order-zone" required></select>
          </div>
          <div class="form-group">
            <label for="edit-order-qty">調整購買張數</label>
            <select id="edit-order-qty" required></select>
            <p class="field-hint">減少張數會立即釋出庫存給其他同學搶票；增加張數會從剩餘庫存扣除。</p>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-teal" id="edit-order-cancel">取消</button>
            <button type="submit" class="btn" id="edit-order-submit">儲存變更</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      modal.classList.add('hidden');
      document.body.classList.remove('modal-open');
      state.editingOrderId = null;
    };
    $('edit-order-backdrop').addEventListener('click', closeModal);
    $('edit-order-close').addEventListener('click', closeModal);
    $('edit-order-cancel').addEventListener('click', closeModal);

    $('edit-order-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const orderId = Number(state.editingOrderId);
      if (!orderId) return;
      const seatZone = ($('edit-order-zone')?.value || '').trim();
      const qty = Number($('edit-order-qty')?.value || 1);
      const errEl = $('edit-order-error');
      const submitBtn = $('edit-order-submit');
      submitBtn.disabled = true;
      submitBtn.textContent = '儲存中...';
      if (errEl) errEl.classList.add('hidden');

      try {
        if (!state.csrfToken) await loadMe();
        const data = await apiFetch('api/orders.php', {
          method: 'PATCH',
          json: { order_id: orderId, seat_zone: seatZone, qty },
        });
        closeModal();
        showFlash(
          `已更新訂單 ${data.order.order_no}（區域：${data.order.seat_zone}｜${data.order.qty} 張；場次剩餘 ${data.remaining_stock} 張）。`,
          'ok'
        );
        await loadOrders();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        } else {
          showFlash(err.message, 'err');
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = '儲存變更';
      }
    });

    return modal;
  }

  function openEditOrderModal(order) {
    const modal = ensureEditOrderModal();
    state.editingOrderId = Number(order.id);
    const maxPerUser = getEventMaxPerUser(order.event_id, order.event_code);
    const summary = $('edit-order-summary');
    if (summary) {
      summary.innerHTML = `
        <div class="booking-summary-title">${escapeHtml(order.title)}</div>
        <div class="booking-summary-row">訂單編號：<span class="mono">${escapeHtml(order.order_no)}</span></div>
        <div class="booking-summary-row">目前張數：<strong>${Number(order.qty)} 張</strong></div>
      `;
    }
    const zoneSel = $('edit-order-zone');
    const zones = getSeatZones(order.event_code);
    const zoneList = order.seat_zone && !zones.includes(order.seat_zone)
      ? [order.seat_zone, ...zones]
      : zones;
    if (zoneSel) {
      zoneSel.innerHTML = zoneList
        .map((z) => `<option value="${escapeHtml(z)}">${escapeHtml(z)}</option>`)
        .join('');
      zoneSel.value = order.seat_zone || zoneList[0];
    }
    const qtySel = $('edit-order-qty');
    if (qtySel) {
      qtySel.innerHTML = Array.from({ length: maxPerUser }, (_, i) => i + 1)
        .map((n) => `<option value="${n}">${n} 張</option>`)
        .join('');
      qtySel.value = String(Math.min(maxPerUser, Math.max(1, Number(order.qty) || 1)));
    }
    const errEl = $('edit-order-error');
    if (errEl) errEl.classList.add('hidden');
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
  }

  function initOrdersPage() {
    const area = $('orders-area');
    const refreshBtn = $('refresh-orders-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        try {
          const ev = await apiFetch('api/events.php');
          state.events = ev.events || [];
        } catch (_) {}
        await loadOrders();
      });
    }
    if (area) {
      area.addEventListener('click', async (e) => {
        const dlBtn = e.target.closest('.download-ticket-btn');
        if (dlBtn) {
          const orderId = Number(dlBtn.dataset.orderId);
          const ord = state.orders.find((o) => Number(o.id) === orderId);
          if (ord) downloadOrderTicket(ord);
          return;
        }
        const editBtn = e.target.closest('.edit-order-btn');
        if (editBtn) {
          const orderId = Number(editBtn.dataset.orderId);
          const ord = state.orders.find((o) => Number(o.id) === orderId);
          if (ord) openEditOrderModal(ord);
          return;
        }
        const cancelBtn = e.target.closest('.cancel-order-btn');
        if (cancelBtn) {
          const orderId = Number(cancelBtn.dataset.orderId);
          const ord = state.orders.find((o) => Number(o.id) === orderId);
          if (!ord) return;
          if (!confirm(`確定要取消訂單 ${ord.order_no}（${ord.qty} 張）並釋出庫存給其他人搶嗎？`)) return;
          cancelBtn.disabled = true;
          cancelBtn.textContent = '釋票中...';
          try {
            if (!state.csrfToken) await loadMe();
            const data = await apiFetch('api/orders.php', {
              method: 'DELETE',
              json: { order_id: orderId },
            });
            showFlash(
              `已取消訂單 ${data.order.order_no}，釋出 ${data.released_qty} 張（該場次目前剩餘 ${data.remaining_stock} 張）。`,
              'ok'
            );
            await loadOrders();
          } catch (err) {
            showFlash(err.message, 'err');
            cancelBtn.disabled = false;
            cancelBtn.textContent = '取消釋票';
          }
        }
      });
    }
    loadMe().then(async () => {
      try {
        const ev = await apiFetch('api/events.php');
        state.events = ev.events || [];
      } catch (_) {}
      await loadOrders();
    });
  }

  // ===== Page 4: upload.html =====
  function renderUploadAccess() {
    const denied = $('admin-denied');
    const panel = $('admin-panel');
    if (!denied || !panel) return;
    const isAdmin = state.user && state.user.role === 'admin';
    denied.classList.toggle('hidden', Boolean(isAdmin));
    panel.classList.toggle('hidden', !isAdmin);
  }

  function renderAdminEvents() {
    const select = $('poster-event-id');
    const tbody = $('admin-events-tbody');
    if (select) {
      const prev = select.value;
      select.innerHTML = state.events
        .map((e) => `<option value="${Number(e.id)}">${escapeHtml(e.title)}（${escapeHtml(e.code)}）</option>`)
        .join('');
      if (prev) select.value = prev;
    }

    if (tbody) {
      tbody.innerHTML = state.events
        .map((e) => {
          const poster = resolvePoster(e.code, e.poster_url);
          const thumb = poster.url
            ? `<img src="${escapeHtml(poster.url)}" alt="${escapeHtml(e.title)}" class="poster-sm" data-fallback-code="${escapeHtml(e.code || 'EVENT')}" />`
            : `<div class="poster-sm" style="display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:#737373;">無海報</div>`;
          const stock = Number(e.stock);
          const stockCls = stock <= 0 ? 'badge badge-soldout' : stock <= 5 ? 'badge badge-warn' : 'badge';
          const open = isSaleOpen(e);
          const saleBadge = open
            ? '<span class="badge badge-ok" style="white-space:nowrap;">OPEN</span>'
            : '<span class="badge badge-warn" style="white-space:nowrap;">CLOSE</span>';
          const s3Badge =
            poster.source === 's3'
              ? `<span class="badge badge-ok" style="white-space:nowrap;">${IS_MOCK ? '已上傳（本機預覽）' : '已上傳（Presigned）'}</span>`
              : poster.source === 'default'
                ? '<span class="badge" style="white-space:nowrap;">預設海報（可覆蓋）</span>'
                : '<span class="badge badge-warn" style="white-space:nowrap;">尚未上傳</span>';
          return `
            <tr>
              <td>${thumb}</td>
              <td class="mono">${escapeHtml(e.code)}</td>
              <td>${escapeHtml(e.title)}</td>
              <td><span class="${stockCls}" style="white-space:nowrap;">${stock <= 0 ? '已售完' : `${stock} 張`}</span></td>
              <td>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  ${saleBadge}
                  ${s3Badge}
                </div>
              </td>
              <td style="white-space:nowrap;">
                <button
                  type="button"
                  class="btn btn-sm toggle-sale-btn"
                  style="white-space:nowrap;min-width:74px;"
                  data-event-id="${Number(e.id)}"
                  data-next-open="${open ? '0' : '1'}"
                >
                  ${open ? 'CLOSE' : 'OPEN'}
                </button>
              </td>
            </tr>`;
        })
        .join('');
    }
  }

  async function loadEventsForAdmin() {
    try {
      const data = await apiFetch('api/events.php');
      state.events = data.events || [];
      renderAdminEvents();
    } catch (err) {
      showFlash(`載入活動列表失敗：${err.message}`, 'err');
    }
  }

  function initUploadPage() {
    const fileInput = $('poster-file');
    const previewImg = $('poster-preview');
    const uploadForm = $('upload-poster-form');
    const resetBtn = $('reset-demo-btn');
    const tbody = $('admin-events-tbody');

    if (tbody) {
      tbody.addEventListener('click', async (e) => {
        const btn = e.target.closest('.toggle-sale-btn');
        if (!btn) return;
        const eventId = Number(btn.dataset.eventId);
        const nextOpen = Number(btn.dataset.nextOpen) === 1;
        btn.disabled = true;
        try {
          if (!state.csrfToken) await loadMe();
          await apiFetch('api/admin/toggle-sale.php', {
            method: 'POST',
            json: { event_id: eventId, sale_open: nextOpen },
          });
          showFlash(nextOpen ? '已切換為 OPEN。' : '已切換為 CLOSE。', 'ok');
          await loadEventsForAdmin();
        } catch (err) {
          showFlash(err.message, 'err');
        } finally {
          btn.disabled = false;
        }
      });
    }

    if (fileInput && previewImg) {
      fileInput.addEventListener('change', () => {
        if (previewObjectUrl) {
          URL.revokeObjectURL(previewObjectUrl);
          previewObjectUrl = null;
        }
        const file = fileInput.files[0];
        if (!file) {
          previewImg.classList.add('hidden');
          previewImg.removeAttribute('src');
          return;
        }
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          showFlash('僅支援 JPG / PNG / WebP 圖片格式。', 'err');
          fileInput.value = '';
          previewImg.classList.add('hidden');
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          showFlash('圖片大小超過 5MB 上限。', 'err');
          fileInput.value = '';
          previewImg.classList.add('hidden');
          return;
        }
        previewObjectUrl = URL.createObjectURL(file);
        previewImg.src = previewObjectUrl;
        previewImg.classList.remove('hidden');
      });
    }

    if (uploadForm) {
      uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = fileInput.files[0];
        if (!file) {
          showFlash('請先選擇海報圖片。', 'err');
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          showFlash('圖片大小不可超過 5MB。', 'err');
          return;
        }

        const btn = $('upload-btn');
        btn.disabled = true;
        btn.textContent = '上傳中...';
        try {
          if (!state.csrfToken) await loadMe();
          const fd = new FormData();
          fd.append('event_id', $('poster-event-id').value);
          fd.append('poster', file);
          const data = await apiFetch('api/admin/upload-poster.php', { method: 'POST', body: fd });
          const msg = data.mock_warn
            ? `已預覽：${data.mock_warn}`
            : '海報已安全上傳至私有 S3 Bucket！';
          showFlash(msg, 'ok');
          const url = safeImageUrl(data.poster_url);
          if (url && previewImg) {
            previewImg.src = url;
            previewImg.classList.remove('hidden');
          }
          fileInput.value = '';
          await loadEventsForAdmin();
        } catch (err) {
          showFlash(err.message, 'err');
        } finally {
          btn.disabled = false;
          btn.textContent = '上傳至 S3';
        }
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        const clearOrders = Boolean($('clear-demo-orders')?.checked);
        resetBtn.disabled = true;
        try {
          if (!state.csrfToken) await loadMe();
          await apiFetch('api/admin/reset-demo.php', {
            method: 'POST',
            json: { clear_orders: clearOrders },
          });
          showFlash('Demo 場次庫存已重設回 4 張。', 'ok');
          await loadEventsForAdmin();
        } catch (err) {
          showFlash(err.message, 'err');
        } finally {
          resetBtn.disabled = false;
        }
      });
    }

    loadMe().then(() => {
      renderUploadAccess();
      if (state.user && state.user.role === 'admin') {
        loadEventsForAdmin();
      }
    });
  }

  // ===== Bootstrap =====
  renderNavbar();
  renderFooterSkeleton();
  renderMockHint();

  if (PAGE === 'index') initIndexPage();
  else if (PAGE === 'login') initLoginPage();
  else if (PAGE === 'orders') initOrdersPage();
  else if (PAGE === 'upload') initUploadPage();
})();