/**
 * TownStore Storage Layer
 * এখন ব্রাউজারের localStorage ব্যবহার করছে।
 * পরে PHP/MySQL বা Node.js API যুক্ত করলে শুধু এই ফাইলটি পরিবর্তন করতে হবে।
 */

const STORAGE_KEYS = {
  PRODUCTS: 'townstore_products_v1',
  SETTINGS: 'townstore_brand_settings_v1'
};

// ডিফল্ট SVG লোগো (Kaya টেক্সট লোগো - ইউজার নিজের ছবি আপলোড না করলে এটি দেখাবে)
const DEFAULT_KAYA_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="120" height="32" viewBox="0 0 120 32">
      <rect x="2" y="2" width="116" height="28" rx="6" fill="none" stroke="#000" stroke-width="2"/>
      <text x="60" y="22" font-family="Georgia, serif" font-size="18" font-weight="bold" text-anchor="middle" fill="#000" letter-spacing="2">KAYA</text>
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
