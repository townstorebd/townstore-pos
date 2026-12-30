/**
 * TownStore Storage Layer + Auto Cloud Sync (Cloudflare KV)
 *
 * - পেজ খুললে ক্লাউড থেকে নিজে থেকে সর্বশেষ ডেটা আসে।
 * - ডেটা বদলালে নিজে থেকে ক্লাউডে সেভ হয়।
 * - অন্য কেউ ক্লাউডে ডেটা বদলালে ওপরে/নিচে নোটিশ আসে, কিছু নিঃশব্দে ওভাররাইট হয় না।
 * - ইন্টারনেট না থাকলে লোকালে সেভ থাকে এবং পরে আবার সেভ করার চেষ্টা চলে।
 */

const CLOUD_SYNC_CONFIG = {
  endpoint: 'https://townstore-sync.info-townstore.workers.dev/state',
  storeKey: 'townstore_main',
  enabled: true,
  autoPullOnLoad: true, // পেজ খুললে নিরাপদভাবে ক্লাউডের সাথে মিলিয়ে নেয়
  autoPushOnChange: true, // ডেটা বদলালে নিজে থেকে ক্লাউডে সেভ করে
  pushDebounceMs: 1200, // শেষ বদলের কত ms পরে সেভ হবে
  checkIntervalMs: 60000 // কত সময় পরপর ক্লাউডে নতুন ডেটা এসেছে কিনা দেখবে
};

const STORAGE_KEYS = {
  PRODUCTS: 'townstore_products_v1',
  SETTINGS: 'townstore_brand_settings_v1',
  POS_PRODUCTS: 'townstore_pos_products_v1',
  LEGACY_PRODUCTS: 'ts_products_v1',
  CUSTOMERS: 'ts_customers_v1',
  SALES: 'ts_sales_v1',
  PURCHASES: 'ts_purchases_v1',
  EXPENSES: 'ts_expenses_v1',
  DUES: 'ts_dues_v1',
  BULK_STOCK: 'ts_bulk_stock_v1',
  ACTIVITY: 'ts_activity_v1',
  STOCK_MOVEMENT: 'ts_stock_movement_v1',
  MIN_STOCK: 'ts_min_stock_v1',
  PURCHASE_ORDERS: 'ts_pos_v1',
  SUPPLIERS: 'ts_suppliers_v1',
  LOANS: 'ts_loans_v1',
  CASHBOX: 'ts_cashbox_v1',
  SYNC_META: 'townstore_cloud_sync_meta_v1'
};

const SYNC_KEYS = [
  STORAGE_KEYS.PRODUCTS,
  STORAGE_KEYS.SETTINGS,
  STORAGE_KEYS.POS_PRODUCTS,
  STORAGE_KEYS.LEGACY_PRODUCTS,
  STORAGE_KEYS.CUSTOMERS,
  STORAGE_KEYS.SALES,
  STORAGE_KEYS.PURCHASES,
  STORAGE_KEYS.EXPENSES,
  STORAGE_KEYS.DUES,
  STORAGE_KEYS.BULK_STOCK,
  STORAGE_KEYS.ACTIVITY,
  STORAGE_KEYS.STOCK_MOVEMENT,
  STORAGE_KEYS.MIN_STOCK,
  STORAGE_KEYS.PURCHASE_ORDERS,
  STORAGE_KEYS.SUPPLIERS,
  STORAGE_KEYS.LOANS,
  STORAGE_KEYS.CASHBOX
];

const DEFAULT_KAYA_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="110" height="125" viewBox="0 0 110 125">
      <text x="55" y="20" font-family="Arial, sans-serif" font-size="18" font-weight="800" text-anchor="middle" fill="#111" letter-spacing="2">KAYA</text>
      <rect x="18" y="27" width="74" height="74" fill="none" stroke="#111" stroke-width="2.2"/>
      <line x1="18" y1="64" x2="92" y2="64" stroke="#111" stroke-width="1.4"/>
      <line x1="55" y1="27" x2="55" y2="101" stroke="#111" stroke-width="1.4"/>
      <circle cx="55" cy="64" r="15" fill="#fff" stroke="#111" stroke-width="2.2"/>
      <circle cx="55" cy="64" r="5" fill="#111"/>
      <polygon points="22,31 48,31 22,57" fill="#111"/>
      <polygon points="62,48 88,64 62,80" fill="#111"/>
      <text x="55" y="118" font-family="Arial, sans-serif" font-size="12.5" font-weight="700" text-anchor="middle" fill="#111">প্রকৃতির ছোঁয়া</text>
    </svg>
  `);


let syncTimer = null;
let retryTimer = null;
let isApplyingCloudData = false;
let syncReady = false; // প্রথম মিলানো শেষ না হওয়া পর্যন্ত অটো-সেভ বন্ধ (খালি ব্রাউজার ক্লাউড মুছে দেবে না)
let pushInFlight = false;
let changeSeq = 0;
let cloudAhead = false;
let initialSyncPromise = null;
let checksStarted = false;
let uiState = { mode: 'idle', by: '' };

function getSyncMeta() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.SYNC_META) || '{}');
  } catch (_) {
    return {};
  }
}

function setSyncMeta(meta) {
  try {
    localStorage.setItem(STORAGE_KEYS.SYNC_META, JSON.stringify(meta || {}));
  } catch (_) {}
}

function collectLocalSnapshot() {
  const snap = {};
  for (const k of SYNC_KEYS) {
    const raw = localStorage.getItem(k);
    if (raw !== null) {
      snap[k] = raw;
    }
  }
  return snap;
}

function applyCloudSnapshot(data) {
  if (!data || typeof data !== 'object') return false;
  let changed = false;
  isApplyingCloudData = true;
  try {
    for (const k of SYNC_KEYS) {
      if (Object.prototype.hasOwnProperty.call(data, k)) {
        const nextVal = typeof data[k] === 'string' ? data[k] : JSON.stringify(data[k]);
        if (localStorage.getItem(k) !== nextVal) {
          localStorage.setItem(k, nextVal);
          changed = true;
        }
      }
    }
  } finally {
    isApplyingCloudData = false;
  }
  return changed;
}

function currentUserName() {
  try {
    const s = JSON.parse(sessionStorage.getItem('townstore_auth_session_v1') || 'null');
    if (s && (s.name || s.userId)) return String(s.name || s.userId);
  } catch (_) {}
  return '';
}

/* ---------- স্ট্যাটাস ব্যাজ ও নোটিশ বার ---------- */

function ensureSyncStyles() {
  if (document.getElementById('ts-sync-style')) return;
  const st = document.createElement('style');
  st.id = 'ts-sync-style';
  st.textContent =
    '#ts-sync-badge{position:fixed;left:12px;bottom:12px;z-index:99998;padding:5px 12px;border-radius:999px;' +
    'font:600 12px "Hind Siliguri",sans-serif;background:#eef2f6;color:#334155;box-shadow:0 1px 4px rgba(0,0,0,.18);}' +
    '#ts-sync-badge.ok{background:#e3f4ea;color:#166534}' +
    '#ts-sync-badge.warn{background:#fee2e2;color:#991b1b}' +
    '#ts-sync-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:52px;z-index:99999;max-width:min(94vw,640px);' +
    'padding:12px 16px;border-radius:10px;background:#fff7ed;color:#7c2d12;border:1px solid #fdba74;' +
    'box-shadow:0 4px 16px rgba(0,0,0,.25);font:600 14px "Hind Siliguri",sans-serif;display:flex;gap:10px;flex-wrap:wrap;align-items:center}' +
    '#ts-sync-bar button{cursor:pointer;border:0;border-radius:8px;padding:6px 12px;font:600 13px "Hind Siliguri",sans-serif;background:#1f5c45;color:#fff}' +
    '#ts-sync-bar button.alt{background:#fff;color:#7c2d12;border:1px solid #fdba74}' +
    '@media print{#ts-sync-badge,#ts-sync-bar{display:none!important}}';
  document.head.appendChild(st);
}

function renderSyncUi() {
  if (typeof document === 'undefined' || !document.body) return;
  ensureSyncStyles();

  let badge = document.getElementById('ts-sync-badge');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'ts-sync-badge';
    document.body.appendChild(badge);
  }
  const m = uiState.mode;
  const map = {
    loading: ['☁ ক্লাউডের সাথে মিলানো হচ্ছে…', ''],
    pending: ['☁ সেভ হবে…', ''],
    saving: ['☁ সেভ হচ্ছে…', ''],
    saved: ['✓ ক্লাউডে সেভ আছে', 'ok'],
    failed: ['⚠ ক্লাউডে সেভ হয়নি — আবার চেষ্টা হবে', 'warn'],
    ahead: ['⚠ নতুন ডেটা এসেছে', 'warn'],
    conflict: ['⚠ ডেটা মেলেনি', 'warn']
  };
  const info = map[m];
  if (info) {
    badge.textContent = info[0];
    badge.className = info[1];
    badge.style.display = '';
  } else {
    badge.style.display = 'none';
  }

  let bar = document.getElementById('ts-sync-bar');
  if (m !== 'ahead' && m !== 'conflict') {
    if (bar) bar.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'ts-sync-bar';
    document.body.appendChild(bar);
  }
  const by = uiState.by || 'অন্য কেউ';
  bar.innerHTML = '';
  const text = document.createElement('span');
  bar.appendChild(text);

  if (m === 'ahead') {
    text.textContent = `${by} ক্লাউডে নতুন ডেটা সেভ করেছেন।`;
    const b = document.createElement('button');
    b.textContent = 'রিফ্রেশ করে নতুন ডেটা নিন';
    b.onclick = async () => {
      b.disabled = true;
      const r = await applyCloudNow();
      if (r && r.ok) location.reload();
      else b.disabled = false;
    };
    bar.appendChild(b);
  } else {
    text.textContent = `${by} ক্লাউডে ডেটা বদলেছেন, আর আপনার এই ডিভাইসেও সেভ-না-হওয়া পরিবর্তন আছে।`;
    const keep = document.createElement('button');
    keep.textContent = 'আমার ডেটা রাখুন';
    keep.onclick = async () => {
      if (!confirm('আপনার ডেটা দিয়ে ক্লাউডের ডেটা প্রতিস্থাপন হবে। নিশ্চিত?')) return;
      const r = await pushToCloud({ force: true, updatedBy: currentUserName() || undefined });
      if (r && r.ok) {
        cloudAhead = false;
        setUi('saved');
      } else {
        alert((r && r.error) || 'সেভ করা যায়নি।');
      }
    };
    const take = document.createElement('button');
    take.className = 'alt';
    take.textContent = 'ক্লাউডের ডেটা নিন';
    take.onclick = async () => {
      if (!confirm('এই ডিভাইসের সেভ-না-হওয়া পরিবর্তন মুছে যাবে। নিশ্চিত?')) return;
      const r = await applyCloudNow();
      if (r && r.ok) location.reload();
    };
    bar.appendChild(keep);
    bar.appendChild(take);
  }
}

function setUi(mode, by) {
  uiState = { mode, by: by || uiState.by || '' };
  renderSyncUi();
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', renderSyncUi);
}

/* ---------- ক্লাউডে সেভ ---------- */

async function pushToCloud(options = {}) {
  if (!CLOUD_SYNC_CONFIG.enabled || !CLOUD_SYNC_CONFIG.endpoint || isApplyingCloudData) {
    return { ok: false, reason: 'disabled_or_applying' };
  }

  const auto = Boolean(options.auto);
  if (auto) {
    if (!syncReady) return { ok: false, reason: 'not_ready' };
    if (pushInFlight) {
      // চলমান সেভ শেষ হলে নতুন পরিবর্তন আবার সেভ হবে
      return { ok: false, reason: 'in_flight' };
    }
    if (getSyncMeta().dirty === false) return { ok: true, skipped: true };
  }

  const meta = getSyncMeta();
  const updatedBy = String(
    options.updatedBy || currentUserName() || meta.updatedBy || 'Team Member'
  ).trim();
  const baseUpdatedAt =
    options.baseUpdatedAt !== undefined ? options.baseUpdatedAt : (meta.updatedAt || null);
  const force = Boolean(options.force);
  const seqAtStart = changeSeq;

  pushInFlight = true;
  if (auto) setUi('saving');

  try {
    const url = `${CLOUD_SYNC_CONFIG.endpoint}?store=${encodeURIComponent(CLOUD_SYNC_CONFIG.storeKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updatedBy,
        baseUpdatedAt,
        force,
        data: collectLocalSnapshot()
      })
    });

    let json = {};
    try {
      json = await res.json();
    } catch (_) {
      json = {};
    }

    if (res.status === 409 || json.conflict) {
      cloudAhead = true;
      if (auto) setUi('conflict', json.serverUpdatedBy || 'Unknown');
      return {
        ok: false,
        status: 409,
        conflict: true,
        error: json.error || 'ক্লাউডে ইতিমধ্যে নতুন আপডেট এসেছে।',
        serverUpdatedAt: json.serverUpdatedAt || null,
        serverUpdatedBy: json.serverUpdatedBy || 'Unknown'
      };
    }

    if (!res.ok || !json.ok) {
      if (auto) {
        setUi('failed');
        scheduleRetry();
      }
      return {
        ok: false,
        status: res.status,
        error: json.error || `সেভ ব্যর্থ হয়েছে (Status: ${res.status})`
      };
    }

    const stillDirty = changeSeq !== seqAtStart; // সেভ চলার সময় আবার বদল হয়েছে কিনা
    const nextMeta = {
      updatedAt: json.updatedAt || new Date().toISOString(),
      updatedBy: json.updatedBy || updatedBy,
      dirty: stillDirty
    };
    setSyncMeta(nextMeta);
    syncReady = true;
    cloudAhead = false;
    if (stillDirty) {
      scheduleCloudPush();
    } else {
      setUi('saved');
    }

    return {
      ok: true,
      status: res.status,
      updatedAt: nextMeta.updatedAt,
      updatedBy: nextMeta.updatedBy
    };
  } catch (err) {
    if (auto) {
      setUi('failed');
      scheduleRetry();
    }
    return { ok: false, reason: 'network_error', error: err?.message || 'নেটওয়ার্ক ত্রুটি' };
  } finally {
    pushInFlight = false;
  }
}

function scheduleCloudPush() {
  if (!CLOUD_SYNC_CONFIG.enabled || !CLOUD_SYNC_CONFIG.autoPushOnChange || isApplyingCloudData) {
    return;
  }
  clearTimeout(syncTimer);
  if (syncReady && !cloudAhead) setUi('pending');
  syncTimer = setTimeout(() => {
    if (cloudAhead) return; // কনফ্লিক্ট মেটানো না পর্যন্ত অটো-সেভ বন্ধ
    pushToCloud({ auto: true });
  }, CLOUD_SYNC_CONFIG.pushDebounceMs || 1200);
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    if (getSyncMeta().dirty && !cloudAhead) pushToCloud({ auto: true });
  }, 15000);
}

/* ---------- ক্লাউড থেকে লোড ---------- */

async function fetchCloudState() {
  const url = `${CLOUD_SYNC_CONFIG.endpoint}?store=${encodeURIComponent(CLOUD_SYNC_CONFIG.storeKey)}&t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    return { ok: false, status: res.status, error: `লোড ব্যর্থ হয়েছে (Status: ${res.status})` };
  }
  return { ok: true, json: await res.json() };
}

// PO ও সাপ্লায়ার আগে সিঙ্ক হতো না। প্রথমবার এই ডিভাইসের তালিকা ক্লাউডের সাথে জোড়া হয়, যাতে কিছু না মোছে।
const LIST_MERGE_FLAG = 'ts_po_sync_merged_v1';
const MERGE_LISTS = { ts_pos_v1: 'id', ts_suppliers_v1: 'name' };

function readRawList(raw) {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

// ক্লাউডের ডেটা বসায়; ক্লাউডে নেই এমন কিছু জোড়া লাগলে true ফেরত দেয়
function applyWithFirstMerge(data) {
  const first = localStorage.getItem(LIST_MERGE_FLAG) === null;
  const before = {};
  for (const k in MERGE_LISTS) before[k] = readRawList(localStorage.getItem(k));

  let changed = applyCloudSnapshot(data);
  let needPush = false;

  if (first) {
    for (const k in MERGE_LISTS) {
      const field = MERGE_LISTS[k];
      const idOf = (x) => String((x && x[field]) || '').trim().toLowerCase();
      const cloud = readRawList(data[k]);
      const seen = new Set(cloud.map(idOf));
      const extra = before[k].filter((x) => !seen.has(idOf(x)));
      if (!extra.length) continue;
      isApplyingCloudData = true;
      try {
        localStorage.setItem(k, JSON.stringify(cloud.concat(extra)));
      } finally {
        isApplyingCloudData = false;
      }
      needPush = true;
    }
    localStorage.setItem(LIST_MERGE_FLAG, '1');
  }
  return { changed, needPush };
}

// ক্লাউডের ডেটা সরাসরি এই ডিভাইসে বসায়
async function applyCloudNow() {
  if (!CLOUD_SYNC_CONFIG.enabled || !CLOUD_SYNC_CONFIG.endpoint) return null;
  try {
    const r = await fetchCloudState();
    if (!r.ok) return r;
    const json = r.json;
    if (json && json.ok && json.data && Object.keys(json.data).length > 0) {
      const { changed, needPush } = applyWithFirstMerge(json.data);
      const nextMeta = {
        updatedAt: json.updatedAt || new Date().toISOString(),
        updatedBy: json.updatedBy || 'Cloud',
        dirty: false
      };
      setSyncMeta(nextMeta);
      syncReady = true;
      cloudAhead = false;
      setUi('saved');
      if (needPush) {
        changeSeq += 1;
        setSyncMeta({ ...nextMeta, dirty: true });
        scheduleCloudPush();
      }
      return { ok: true, changed, updatedAt: nextMeta.updatedAt, updatedBy: nextMeta.updatedBy };
    }
    // ক্লাউড এখনো খালি: এই ডিভাইসের ডেটাই প্রথম সেভ হবে
    syncReady = true;
    return { ok: true, changed: false, empty: true, updatedAt: json?.updatedAt || null, updatedBy: json?.updatedBy || null };
  } catch (err) {
    return { ok: false, reason: 'network_error', error: err?.message || 'নেটওয়ার্ক ত্রুটি' };
  }
}

function afterInitialSync(r) {
  if (r && r.ok && r.changed) {
    const tag = String(r.updatedAt || '');
    let already = false;
    try {
      already = sessionStorage.getItem('ts_cloud_reloaded') === tag;
      if (!already) sessionStorage.setItem('ts_cloud_reloaded', tag);
    } catch (_) {}
    if (!already) {
      location.reload(); // নতুন ডেটা নিয়ে পেজ আবার লোড হবে
      return;
    }
  }
  startBackgroundChecks();
}

// পেজ খোলার সময় নিরাপদ মিলানো (একবারই চলে)
function startAutoSync() {
  if (initialSyncPromise) return initialSyncPromise;
  initialSyncPromise = (async () => {
    if (!CLOUD_SYNC_CONFIG.enabled || !CLOUD_SYNC_CONFIG.endpoint) {
      return { ok: true, changed: false, skipped: true };
    }
    setUi('loading');
    const meta = getSyncMeta();

    // ১) এই ব্রাউজার আগে কখনো ক্লাউডের সাথে মেলেনি: ক্লাউডের ডেটাই সঠিক ধরা হবে
    if (!meta.updatedAt) {
      const r = await applyCloudNow();
      if (!r || !r.ok) setUi('failed');
      else if (!(r.changed)) setUi(r.empty ? 'idle' : 'saved');
      afterInitialSync(r);
      return r;
    }

    // ২) এই ডিভাইসে সেভ-না-হওয়া পরিবর্তন থাকতে পারে: আগে সেভ করার চেষ্টা (ক্লাউডের ডেটা ওভাররাইট করা হয় না)
    if (meta.dirty !== false) {
      syncReady = true;
      const p = await pushToCloud({ auto: true });
      if (p && p.conflict) {
        setUi('conflict', p.serverUpdatedBy);
        return { ok: true, changed: false, conflict: true };
      }
      if (!p || !p.ok) {
        setUi('failed');
        scheduleRetry();
      }
      afterInitialSync({ ok: true, changed: false });
      return { ok: Boolean(p && p.ok), changed: false };
    }

    // ৩) সব সেভ করা আছে: ক্লাউড থেকে সর্বশেষ ডেটা আনি
    const r = await applyCloudNow();
    if (!r || !r.ok) setUi('failed');
    else if (!r.changed) setUi('saved');
    afterInitialSync(r);
    return r;
  })();
  return initialSyncPromise;
}

async function pullFromCloud(force = false) {
  if (!CLOUD_SYNC_CONFIG.enabled || !CLOUD_SYNC_CONFIG.endpoint) return null;
  if (!force) {
    if (!CLOUD_SYNC_CONFIG.autoPullOnLoad) {
      return { ok: true, changed: false, skipped: true, updatedAt: null };
    }
    return startAutoSync();
  }
  return applyCloudNow();
}

/* ---------- ব্যাকগ্রাউন্ডে নতুন ডেটা আছে কিনা দেখা ---------- */

function startBackgroundChecks() {
  if (checksStarted || !CLOUD_SYNC_CONFIG.enabled) return;
  checksStarted = true;

  const tick = async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (pushInFlight || cloudAhead) return;
    const meta = getSyncMeta();
    if (meta.dirty) {
      pushToCloud({ auto: true }); // সেভ-না-হওয়া পরিবর্তন থাকলে আবার চেষ্টা
      return;
    }
    try {
      const r = await fetchCloudState();
      if (!r.ok || pushInFlight) return;
      const j = r.json;
      const now = getSyncMeta();
      // শুধু আমাদের জানা সংস্করণের চেয়ে নতুন হলেই নোটিশ (KV-র পুরোনো কপি ফেরত এলে ভুল নোটিশ আসবে না)
      if (j && j.ok && j.updatedAt && String(j.updatedAt) > String(now.updatedAt || '') && !now.dirty) {
        cloudAhead = true;
        setUi('ahead', j.updatedBy);
      }
    } catch (_) {}
  };

  setInterval(tick, CLOUD_SYNC_CONFIG.checkIntervalMs || 60000);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tick();
    });
  }
}

/* ---------- localStorage বদল ধরা ---------- */

const origSetItem = localStorage.setItem.bind(localStorage);
const origGetItem = localStorage.getItem.bind(localStorage);
localStorage.setItem = function (key, value) {
  const isSyncKey = SYNC_KEYS.includes(key);
  const prev = isSyncKey ? origGetItem(key) : null;
  origSetItem(key, value);
  // শুধু আসলেই বদলালে "সেভ-না-হওয়া" ধরা হবে
  if (isSyncKey && !isApplyingCloudData && prev !== String(value)) {
    changeSeq += 1;
    const m = getSyncMeta();
    if (m.dirty !== true) setSyncMeta({ ...m, dirty: true });
    scheduleCloudPush();
  }
};

// সেভ চলাকালীন বা বাকি থাকলে ট্যাব বন্ধ করার আগে সতর্ক করা
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('beforeunload', (e) => {
    if (pushInFlight || (getSyncMeta().dirty === true && CLOUD_SYNC_CONFIG.autoPushOnChange)) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}


const Storage = {
  getProducts() {
    const raw = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    return raw ? JSON.parse(raw) : [];
  },

  saveProducts(products) {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
  },

  getBrandSettings() {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    return raw
      ? JSON.parse(raw)
      : {
          kayaLogo: DEFAULT_KAYA_SVG,
          townstoreLogo: ''
        };
  },

  saveBrandSettings(settings) {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  },

  getSyncMeta,
  // বাইরে থেকে মেটা সেট হলে (যেমন ম্যানুয়াল লোড) সেটাকে "সিঙ্ক সম্পন্ন" ধরা হয়
  setSyncMeta: (m) => setSyncMeta({ dirty: false, ...(m || {}) }),

  async fetchCsvFromUrl(csvUrl = 'data/products.csv') {
    const cacheBustUrl = `${csvUrl}${csvUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const response = await fetch(cacheBustUrl, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`CSV লোড করা যায়নি (Status: ${response.status})`);
    }
    return await response.text();
  },

  syncNow: (opts = {}) => pushToCloud(opts),
  pullNow: () => pullFromCloud(true)
};


window.TownStoreCloudSync = {
  config: CLOUD_SYNC_CONFIG,
  getMeta: getSyncMeta,
  setMeta: setSyncMeta,
  // আর্গুমেন্ট ছাড়া ডাকলে (accounts.js) নিরাপদ অটো-সেভ শিডিউল হয়; আর্গুমেন্ট দিলে সরাসরি সেভ
  push: (opts) => {
    if (opts && Object.keys(opts).length > 0) return pushToCloud(opts);
    scheduleCloudPush();
    return Promise.resolve({ ok: true, scheduled: true });
  },
  pull: (force = true) => pullFromCloud(force)
};

if (CLOUD_SYNC_CONFIG.enabled && CLOUD_SYNC_CONFIG.autoPullOnLoad) {
  startAutoSync();
}


// ===== বাংলা সংখ্যার ফন্ট =====
// Hind Siliguri-তে বাংলা 1 চেনা কঠিন, তাই শুধু বাংলা সংখ্যাগুলো Noto Sans Bengali (SIL OFL) দিয়ে দেখানো হয়।
// বাকি সব লেখা আগের ফন্টেই থাকে। ফন্টটি ফাইলের ভেতরেই আছে, ইন্টারনেট লাগে না।
(function () {
  const FONTS = {
    400: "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",
    500: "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",
    600: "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",
    700: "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",
  };
  let css = "";
  ["Hind Siliguri", "TS Digits"].forEach(function (family) {
    Object.keys(FONTS).forEach(function (weight) {
      css += "@font-face{font-family:'" + family + "';font-style:normal;font-weight:" + weight +
        ";src:url(data:font/woff2;base64," + FONTS[weight] + ") format('woff2');unicode-range:U+09E6-09EF}";
    });
  });
  // পণ্য ও বারকোড পেজ অন্য ফন্ট ব্যবহার করে
  if (!document.querySelector('link[href*="Hind+Siliguri"]')) {
    css += "body{font-family:'TS Digits','Segoe UI',Tahoma,Geneva,Verdana,sans-serif}";
  }
  css += "input,select,textarea,button{font-family:'TS Digits','Hind Siliguri','Segoe UI',sans-serif}";
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
})();
