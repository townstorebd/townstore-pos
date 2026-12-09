/**
 * TownStore Storage Layer + Safe Cloudflare KV Sync
 * Local edits/deletions are protected from being overwritten by stale cloud snapshots.
 */

const CLOUD_SYNC_CONFIG = {
  endpoint: 'https://townstore-sync.info-townstore.workers.dev/state',
  storeKey: 'townstore_main',
  enabled: true,
  autoPullOnLoad: false, // পেজ খুললেই পুরোনো ক্লাউড ডেটা দিয়ে লোকাল ওভাররাইট করবে না
  pushDebounceMs: 400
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
  BULK_STOCK: 'ts_bulk_stock_v1'
};

const SYNC_KEYS = Object.values(STORAGE_KEYS);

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
let isApplyingCloudData = false;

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
      if (Object.prototype.hasOwnProperty.call(data, k) && typeof data[k] === 'string') {
        if (localStorage.getItem(k) !== data[k]) {
          localStorage.setItem(k, data[k]);
          changed = true;
        }
      }
    }
  } finally {
    isApplyingCloudData = false;
  }
  return changed;
}

async function pushToCloud() {
  if (!CLOUD_SYNC_CONFIG.enabled || !CLOUD_SYNC_CONFIG.endpoint || isApplyingCloudData) {
    return { ok: false, reason: 'disabled_or_applying' };
  }
  try {
    const url = `${CLOUD_SYNC_CONFIG.endpoint}?store=${encodeURIComponent(CLOUD_SYNC_CONFIG.storeKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updatedAt: new Date().toISOString(),
        data: collectLocalSnapshot()
      })
    });
    return { ok: res.ok, status: res.status };
  } catch (_) {
    return { ok: false, reason: 'network_error' };
  }
}

function scheduleCloudPush() {
  if (!CLOUD_SYNC_CONFIG.enabled || isApplyingCloudData) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushToCloud, CLOUD_SYNC_CONFIG.pushDebounceMs || 400);
}

async function pullFromCloud(force = false) {
  if (!CLOUD_SYNC_CONFIG.enabled || !CLOUD_SYNC_CONFIG.endpoint) return null;
  if (!force && !CLOUD_SYNC_CONFIG.autoPullOnLoad) {
    return { changed: false, skipped: true, updatedAt: null };
  }
  try {
    const url = `${CLOUD_SYNC_CONFIG.endpoint}?store=${encodeURIComponent(CLOUD_SYNC_CONFIG.storeKey)}&t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    if (json && json.ok && json.data && Object.keys(json.data).length > 0) {
      const changed = applyCloudSnapshot(json.data);
      return { changed, updatedAt: json.updatedAt || null };
    }
    return { changed: false, updatedAt: null };
  } catch (_) {
    return null;
  }
}

const origSetItem = localStorage.setItem.bind(localStorage);
localStorage.setItem = function (key, value) {
  origSetItem(key, value);
  if (SYNC_KEYS.includes(key) && !isApplyingCloudData) {
    scheduleCloudPush();
  }
};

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

  async fetchCsvFromUrl(csvUrl = 'data/products.csv') {
    const cacheBustUrl = `${csvUrl}${csvUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const response = await fetch(cacheBustUrl, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`CSV লোড করা যায়নি (Status: ${response.status})`);
    }
    return await response.text();
  },

  syncNow: pushToCloud,
  pullNow: () => pullFromCloud(true)
};

window.TownStoreCloudSync = {
  config: CLOUD_SYNC_CONFIG,
  push: pushToCloud,
  pull: (force = true) => pullFromCloud(force)
};
