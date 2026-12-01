/**
 * TownStore Storage Layer
 * এখন ব্রাউজারের localStorage ব্যবহার করছে।
 * পরে PHP/MySQL বা Node.js API যুক্ত করলে শুধু এই ফাইলটি পরিবর্তন করতে হবে।
 */

const STORAGE_KEYS = {
  PRODUCTS: 'townstore_products_v1',
  SETTINGS: 'townstore_brand_settings_v1'
};

// ডিফল্ট SVG লোগো (KAYA + প্রকৃতির ছোঁয়া স্টাইল)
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
          townstoreLogo: '' // পরবর্তী ধাপে POS রিসিট প্রিন্টের জন্য ব্যবহৃত হবে
        };
  },

  saveBrandSettings(settings) {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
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
  }
};
