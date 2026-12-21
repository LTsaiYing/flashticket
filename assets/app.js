(() => {
  'use strict';

  /**
   * 假資料開關：
   * 'auto' -> 本機（localhost / 127.0.0.1 / file://）自動使用假資料；部署到 EC2 ALB 自動改打 PHP API
   * true   -> 強制假資料
   * false  -> 強制走真實 PHP + RDS + S3 後端
   */
  const USE_MOCK = 'auto';

  const IS_MOCK =
    USE_MOCK === true ||
    (USE_MOCK === 'auto' &&
      (['localhost', '127.0.0.1', ''].includes(window.location.hostname) ||
        window.location.protocol === 'file:'));

  const PAGE = document.body.dataset.page || 'index';
  // 從 v1 升到 v2，讓瀏覽器自動避開舊的 4 場 sessionStorage 快取，重整就會看到 6 場
  const MOCK_STORAGE_KEY = 'flashticket_mock_state_v2';
  const ALLOWED_NEXT = ['index.html', 'orders.html', 'upload.html'];

  const MOCK_NODES = [
    { hostname: 'ip-10-0-10-21.ec2.internal', private_ip: '10.0.10.21' },
    { hostname: 'ip-10-0-20-34.ec2.internal', private_ip: '10.0.20.34' },
  ];

  const DEFAULT_MOCK_EVENTS = [
    {
      id: 1,
      code: 'DEMO-UAT06',
      title: '[UAT-06 現場體驗] FlashTicket 實機秒殺搶票場',
      event_time: '2026-12-24 14:30',
      venue: '台北大安校區 示範演講廳',
      price: 0,
      stock: 4,
      max_per_user: 1,
      is_demo: 1,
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
      poster_url: null,
    },
    {
      id: 6,
      code: 'ART-EXPO-2027',
      title: '光影建築當代藝術特展',
      event_time: '2027-02-20 10:00',
      venue: '松山文創園區 1 號倉庫',
      price: 380,
      stock: 28,
      max_per_user: 4,
      is_demo: 0,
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
    flashTimer = setTimeout(() => el.classList.add('hidden'), 6000);
  }

  // ===== Mock Storage (cross-page persistence in Live Server) =====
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
      const evt = db.events.find((e) => e.id === eventId);
      if (!evt) {
        const err = new Error('找不到該活動場次');
        err.status = 404;
        throw err;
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
          ${isAdmin ? `<a href="upload.html"${activeLinkAttr('upload')}>海報管理</a>` : ''}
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

  // 只綁定一次全域事件，避免 renderNavbar 重繪時重複註冊
  document.addEventListener('click', (e) => {
    const nav = $('navbar');
    if (nav && nav.classList.contains('is-open') && !nav.contains(e.target)) {
      closeNavMenu();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeNavMenu();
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
        ? '<br>測試管理員：輸入 <code>admin@flashticket.local</code>（任意 8 碼密碼）即可開啟「海報管理」；其他 Email 皆為一般會員。'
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
        const soldOut = stock <= 0;
        const low = !soldOut && stock <= 5;
        const badgeCls = soldOut ? 'badge badge-soldout' : low ? 'badge badge-warn' : 'badge badge-ok';
        const badgeText = soldOut ? '已售完' : `剩餘 ${stock} 張`;
        const maxSelectable = Math.max(1, Math.min(Number(evt.max_per_user) || 1, stock || 1));
        const posterHref = safeImageUrl(evt.poster_url);
        const posterHtml = posterHref
          ? `<img src="${escapeHtml(posterHref)}" alt="${escapeHtml(evt.title)}" class="poster" loading="lazy" />`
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
                <span class="${badgeCls}">${escapeHtml(badgeText)}</span>
                ${demoBadge}
              </div>
              <h3 style="margin-top:4px;">${escapeHtml(evt.title)}</h3>
              <div class="meta">時間：${escapeHtml(evt.event_time)}</div>
              <div class="meta">地點：${escapeHtml(evt.venue)}</div>
              <div class="meta">票價：<strong>${escapeHtml(priceLabel)}</strong> ｜ 每人限購 ${Number(evt.max_per_user)} 張</div>
              <div style="margin-top:auto;padding-top:12px;display:flex;flex-direction:column;gap:8px;">
                <div class="form-group" style="margin-bottom:0;">
                  <select data-qty-for="${Number(evt.id)}" aria-label="選擇張數" ${soldOut ? 'disabled' : ''}>
                    ${optionsHtml}
                  </select>
                </div>
                <button
                  type="button"
                  class="btn btn-full buy-btn"
                  data-event-id="${Number(evt.id)}"
                  ${soldOut ? 'disabled' : ''}
                >
                  ${soldOut ? '已售完' : '立即搶票'}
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
        const select = grid.querySelector(`[data-qty-for="${eventId}"]`);
        const qty = Number(select ? select.value : 1);
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = '搶票中...';

        try {
          const data = await apiFetch('api/orders.php', {
            method: 'POST',
            json: { event_id: eventId, qty },
          });
          showFlash(
            `搶票成功！訂單編號 ${data.order.order_no}（剩餘 ${data.remaining_stock} 張）。可至「我的訂單」查看。`,
            'ok'
          );
          await loadEventsForIndex();
        } catch (err) {
          if (err.status === 401) {
            window.location.href = 'login.html?next=index.html';
            return;
          }
          showFlash(err.message, 'err');
          await loadEventsForIndex();
        } finally {
          btn.disabled = false;
          btn.textContent = origText;
        }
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
        const posterHref = safeImageUrl(o.poster_url);
        const thumb = posterHref
          ? `<img src="${escapeHtml(posterHref)}" alt="${escapeHtml(o.title)}" class="poster-sm" />`
          : `<div class="poster-sm" style="display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:#737373;">無海報</div>`;
        const amountLabel =
          Number(o.total_amount) === 0
            ? '免費'
            : `NT$ ${Number(o.total_amount).toLocaleString('zh-TW')}`;
        return `
          <tr>
            <td>${thumb}</td>
            <td class="mono">${escapeHtml(o.order_no)}</td>
            <td>
              <strong>${escapeHtml(o.title)}</strong>
              <div class="meta">${escapeHtml(o.event_time)} ｜ ${escapeHtml(o.venue)}</div>
            </td>
            <td>${Number(o.qty)} 張</td>
            <td>${escapeHtml(amountLabel)}</td>
            <td><span class="badge badge-ok">${escapeHtml(o.status)}</span></td>
            <td class="meta mono">${escapeHtml(o.created_at)}</td>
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
              <th>張數</th>
              <th>金額</th>
              <th>狀態</th>
              <th>下單時間</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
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

  function initOrdersPage() {
    const refreshBtn = $('refresh-orders-btn');
    if (refreshBtn) refreshBtn.addEventListener('click', loadOrders);
    loadMe().then(loadOrders);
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
          const posterHref = safeImageUrl(e.poster_url);
          const thumb = posterHref
            ? `<img src="${escapeHtml(posterHref)}" alt="${escapeHtml(e.title)}" class="poster-sm" />`
            : `<div class="poster-sm" style="display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:#737373;">無海報</div>`;
          const stock = Number(e.stock);
          const stockCls = stock <= 0 ? 'badge badge-soldout' : stock <= 5 ? 'badge badge-warn' : 'badge';
          const s3Badge = posterHref
            ? '<span class="badge badge-ok">已上傳（Presigned）</span>'
            : '<span class="badge badge-warn">尚未上傳</span>';
          return `
            <tr>
              <td>${thumb}</td>
              <td class="mono">${escapeHtml(e.code)}</td>
              <td>${escapeHtml(e.title)}</td>
              <td><span class="${stockCls}">${stock <= 0 ? '已售完' : `${stock} 張`}</span></td>
              <td>${s3Badge}</td>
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