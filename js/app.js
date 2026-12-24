/**
 * TownStore & Kaya POS - Complete Main Application Logic
 */

document.addEventListener('DOMContentLoaded', () => {
  const DEFAULT_LOGO = 'images/kaya-logo.png';

  const PRODUCTS_STORAGE_KEY = 'townstore_pos_products_v1';
  const BRAND_STORAGE_KEY = 'townstore_pos_brand_v1';

  // Safe Storage Adapter
  function loadProductsSafe() {
    try {
      const fromPosKeyRaw = localStorage.getItem(PRODUCTS_STORAGE_KEY);
      const fromMainKeyRaw =
        typeof Storage !== 'undefined' && typeof Storage.getProducts === 'function'
          ? Storage.getProducts()
          : null;

      const posList = fromPosKeyRaw ? JSON.parse(fromPosKeyRaw) : [];
      const mainList = Array.isArray(fromMainKeyRaw) ? fromMainKeyRaw : [];

      if (Array.isArray(posList) && posList.length > 0 && Array.isArray(mainList) && mainList.length > 0) {
        const mergedBySku = new Map();
        mainList.forEach((item) => {
          const key = String(item.sku || item.id || '').toLowerCase();
          if (key) mergedBySku.set(key, item);
        });
        posList.forEach((item) => {
          const key = String(item.sku || item.id || '').toLowerCase();
          if (!key) return;
          const prev = mergedBySku.get(key);
          mergedBySku.set(key, prev ? { ...prev, ...item } : item);
        });
        return Array.from(mergedBySku.values());
      }

      if (Array.isArray(posList) && posList.length > 0) return posList;
      if (Array.isArray(mainList) && mainList.length > 0) return mainList;
      return [];
    } catch (e) {
      console.error('Error loading products:', e);
      return [];
    }
  }

  function saveProductsSafe(list) {
    try {
      const safeList = Array.isArray(list) ? list : [];
      localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(safeList));
      if (typeof Storage !== 'undefined' && typeof Storage.saveProducts === 'function') {
        Storage.saveProducts(safeList);
      }
    } catch (e) {
      console.error('Error saving products:', e);
    }
  }

  // আগে সেভ হয়ে থাকা বিকল্প (আঁকা) SVG লোগো বাদ দিয়ে আসল লোগো ফাইল ব্যবহার করা হয়
  function isPlaceholderLogo(src) {
    return String(src).trim().startsWith('data:image/svg+xml;utf8,');
  }

  function loadBrandSettingsSafe() {
    try {
      if (typeof Storage !== 'undefined' && typeof Storage.getBrandSettings === 'function') {
        const s = Storage.getBrandSettings();
        if (s && typeof s === 'object') {
          const cleanLogo =
            typeof s.kayaLogo === 'string' && s.kayaLogo.trim() && !isPlaceholderLogo(s.kayaLogo)
              ? s.kayaLogo.trim()
              : DEFAULT_LOGO;
          return {
            showLogo: typeof s.showLogo === 'boolean' ? s.showLogo : true,
            showPrice: typeof s.showPrice === 'boolean' ? s.showPrice : true,
            kayaLogo: cleanLogo
          };
        }
      }
      const raw = localStorage.getItem(BRAND_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const cleanParsedLogo =
        typeof parsed.kayaLogo === 'string' && parsed.kayaLogo.trim() && !isPlaceholderLogo(parsed.kayaLogo)
          ? parsed.kayaLogo.trim()
          : DEFAULT_LOGO;
      return {
        showLogo: typeof parsed.showLogo === 'boolean' ? parsed.showLogo : true,
        showPrice: typeof parsed.showPrice === 'boolean' ? parsed.showPrice : true,
        kayaLogo: cleanParsedLogo
      };
    } catch (e) {
      return { showLogo: true, showPrice: true, kayaLogo: DEFAULT_LOGO };
    }
  }

  function saveBrandSettingsSafe(settings) {
    try {
      localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(settings));
      if (typeof Storage !== 'undefined' && typeof Storage.saveBrandSettings === 'function') {
        Storage.saveBrandSettings(settings);
      }
    } catch (e) {
      console.error('Error saving brand settings:', e);
    }
  }

  async function fetchCsvTextSafe(url) {
    if (typeof Storage !== 'undefined' && typeof Storage.fetchCsvFromUrl === 'function') {
      return await Storage.fetchCsvFromUrl(url);
    }
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  }

  // Extract unit & quantity from product text if not explicitly set
  function detectUnitFromText(text) {
    const str = String(text || '').toLowerCase();
    const match = str.match(/(\d+(?:\.\d+)?)\s*(কেজি|kg|গ্রাম|gm|g|লিটার|liter|litre|l|মিলি|ml|পিস|pcs|pc|প্যাকেট|pkt|ডজন|doz|বক্স|box)\b/i);
    if (!match) return { unitQty: '', unit: '' };

    const qty = parseFloat(match[1]) || '';
    const rawUnit = match[2].toLowerCase();
    let unit = '';
    if (['কেজি', 'kg'].includes(rawUnit)) unit = 'কেজি';
    else if (['গ্রাম', 'gm', 'g'].includes(rawUnit)) unit = 'গ্রাম';
    else if (['লিটার', 'liter', 'litre', 'l'].includes(rawUnit)) unit = 'লিটার';
    else if (['মিলি', 'ml'].includes(rawUnit)) unit = 'মিলি';
    else if (['পিস', 'pcs', 'pc'].includes(rawUnit)) unit = 'পিস';
    else if (['প্যাকেট', 'pkt'].includes(rawUnit)) unit = 'প্যাকেট';
    else if (['ডজন', 'doz'].includes(rawUnit)) unit = 'ডজন';
    else if (['বক্স', 'box'].includes(rawUnit)) unit = 'বক্স';

    return { unitQty: qty, unit };
  }

  function formatUnitDisplay(p) {
    const qty = p.unitQty !== undefined && p.unitQty !== null && String(p.unitQty).trim() !== ''
      ? p.unitQty
      : '';
    const unit = String(p.unit || '').trim();
    if (!qty && !unit) return '-';
    return `${qty} ${unit}`.trim();
  }

  function formatCategoryDisplay(p) {
    const cat = String(p.category || '').trim();
    const sub = String(p.subcategory || '').trim();
    if (!cat && !sub) return '<span style="color:#94a3b8;">ক্যাটাগরি ছাড়া</span>';
    if (cat && sub) return `<strong>${escapeHtml(cat)}</strong><br><small style="color:#64748b">${escapeHtml(sub)}</small>`;
    return `<strong>${escapeHtml(cat || sub)}</strong>`;
  }

  // DOM Elements
  const productForm = document.getElementById('product-form') || document.querySelector('form');
  const productIdInput = document.getElementById('product-id');
  const productNameInput = document.getElementById('product-name');
  const productCategoryInput = document.getElementById('product-category');
  const productSubcategoryInput = document.getElementById('product-subcategory');
  const productUnitQtyInput = document.getElementById('product-unit-qty');
  const productUnitSelect = document.getElementById('product-unit');
  const productSkuInput = document.getElementById('product-sku');
  const productBrandInput = document.getElementById('product-brand');
  const productBuyPriceInput = document.getElementById('buy-price') || document.getElementById('product-buy-price');
  const productSellPriceInput = document.getElementById('sell-price') || document.getElementById('product-sell-price');
  const productDealerPriceInput = document.getElementById('dealer-price');
  const productStockInput = document.getElementById('stock-qty') || document.getElementById('product-stock');
  const generateSkuBtn = document.getElementById('generate-sku-btn');
  const cancelEditBtn = document.getElementById('cancel-edit-btn');
  const formTitle = document.getElementById('form-title');
  const saveProductBtn = document.getElementById('save-product-btn');

  const productListBody = document.getElementById('product-list-body');
  const productCountSpan = document.getElementById('product-count');
  const searchInput = document.getElementById('search-product');
  const filterCategorySelect = document.getElementById('filter-category-select');

  const syncUserNameInput = document.getElementById('sync-user-name');
  const btnCloudLoad = document.getElementById('btn-cloud-load');
  const btnCloudSave = document.getElementById('btn-cloud-save');
  const cloudSyncStatusSpan = document.getElementById('cloud-sync-status');

  const selectAllProductsCheckbox = document.getElementById('select-all-products');
  const selectedProductsCountSpan = document.getElementById('selected-products-count');
  const selectUncategorizedBtn = document.getElementById('select-uncategorized-btn');
  const clearSelectionBtn = document.getElementById('clear-selection-btn');
  const bulkAssignCategoryInput = document.getElementById('bulk-assign-category');
  const bulkAssignSubcategoryInput = document.getElementById('bulk-assign-subcategory');
  const applyBulkCategoryBtn = document.getElementById('apply-bulk-category-btn');

  const csvFileInput = document.getElementById('csv-file-input');
  const csvDefaultBrand = document.getElementById('csv-default-brand');
  const downloadSampleCsvBtn = document.getElementById('download-sample-csv-btn');
  const csvPreviewSection = document.getElementById('csv-preview-card') || document.getElementById('csv-preview-section');
  const csvPreviewBody = document.getElementById('csv-preview-body');
  const csvPreviewCount = document.getElementById('csv-preview-count');
  const csvBulkCategoryInput = document.getElementById('csv-bulk-category');
  const csvBulkSubcategoryInput = document.getElementById('csv-bulk-subcategory');
  const applyCsvBulkCatBtn = document.getElementById('apply-csv-bulk-cat-btn');
  const confirmCsvImportBtn = document.getElementById('confirm-csv-import-btn');
  const cancelCsvImportBtn = document.getElementById('cancel-csv-import-btn');

  const syncLiveCsvBtn = document.getElementById('sync-live-csv-btn');
  const liveCsvUrlInput = document.getElementById('live-csv-url');
  const autoSyncCsvCheckbox = document.getElementById('auto-sync-csv');

  const showKayaLogoCheckbox = document.getElementById('show-kaya-logo');
  const showStickerPriceCheckbox = document.getElementById('show-sticker-price');
  const showMfgExpCheckbox = document.getElementById('show-mfg-exp');
  const kayaLogoUploadInput = document.getElementById('kaya-logo-upload');
  const resetLogoBtn = document.getElementById('reset-logo-btn');
  const stickerSizeSelect = document.getElementById('sticker-size');
  const paperSizeSelect = document.getElementById('paper-size-select');
  const stickerColsInput = document.getElementById('sticker-cols-input');
  const stickerHeightMmInput = document.getElementById('sticker-height-mm');

  const printQueueBody = document.getElementById('print-queue-body');
  const totalStickersCount = document.getElementById('total-stickers-count');
  const clearQueueBtn = document.getElementById('clear-queue-btn');
  const printStickersBtn = document.getElementById('print-stickers-btn');
  const printArea = document.getElementById('print-area');

  // State
  let products = loadProductsSafe();
  let brandSettings = loadBrandSettingsSafe();
  let printQueue = [];
  let pendingCsvItems = [];
  let selectedIds = new Set();

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function getDefaultMfgExp() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yy = now.getFullYear();
    const nextYy = now.getFullYear() + 1;
    return {
      mfg: `${dd}/${mm}/${yy}`,
      exp: `${dd}/${mm}/${nextYy}`
    };
  }

  function generateUniqueSku(brand = 'Kaya') {
    const prefix = brand === 'Kaya' ? 'KY' : 'TS';
    const existingSkus = new Set(products.map((p) => String(p.sku || '').toUpperCase()));
    let num = 1001 + products.length;
    let candidate = `${prefix}-${num}`;
    while (existingSkus.has(candidate.toUpperCase())) {
      num += 1;
      candidate = `${prefix}-${num}`;
    }
    return candidate;
  }

  function getFormNumberInputs() {
    if (!productForm) return [];
    return Array.from(productForm.querySelectorAll('input[type="number"]'));
  }

  function setFormValues({
    id = '',
    name = '',
    category = '',
    subcategory = '',
    unitQty = '',
    unit = '',
    sku = '',
    brand = 'Kaya',
    buyPrice = 0,
    sellPrice = 0,
    dealerPrice = 0,
    stock = 0
  }) {
    if (productIdInput) productIdInput.value = id;
    if (productNameInput) productNameInput.value = name;
    if (productCategoryInput) productCategoryInput.value = category;
    if (productSubcategoryInput) productSubcategoryInput.value = subcategory;
    if (productUnitQtyInput) productUnitQtyInput.value = unitQty;
    if (productUnitSelect) productUnitSelect.value = unit;
    if (productSkuInput) productSkuInput.value = sku;
    if (productBrandInput) productBrandInput.value = brand;

    const numInputs = getFormNumberInputs().filter(
      (el) => el.id !== 'product-unit-qty'
    );
    if (productBuyPriceInput) productBuyPriceInput.value = buyPrice;
    else if (numInputs[0]) numInputs[0].value = buyPrice;

    if (productSellPriceInput) productSellPriceInput.value = sellPrice;
    else if (numInputs[1]) numInputs[1].value = sellPrice;

    if (productStockInput) productStockInput.value = stock;
    else if (numInputs[2]) numInputs[2].value = stock;
  }

  function readFormValues() {
    const numInputs = getFormNumberInputs().filter(
      (el) => el.id !== 'product-unit-qty'
    );
    const name = (productNameInput?.value || '').trim();
    const category = (productCategoryInput?.value || '').trim();
    const subcategory = (productSubcategoryInput?.value || '').trim();
    const rawUnitQty = (productUnitQtyInput?.value || '').trim();
    const unitQty = rawUnitQty === '' ? '' : parseFloat(rawUnitQty) || '';
    const unit = (productUnitSelect?.value || '').trim();
    const brand = productBrandInput?.value || 'Kaya';
    const sku = (productSkuInput?.value || '').trim() || generateUniqueSku(brand);

    const buyRaw = productBuyPriceInput ? productBuyPriceInput.value : numInputs[0]?.value;
    const sellRaw = productSellPriceInput ? productSellPriceInput.value : numInputs[1]?.value;
    const stockRaw = productStockInput ? productStockInput.value : numInputs[2]?.value;

    return {
      name,
      category,
      subcategory,
      unitQty,
      unit,
      sku,
      brand,
      buyPrice: parseFloat(buyRaw) || 0,
      sellPrice: parseFloat(sellRaw) || 0,
      dealerPrice: parseFloat(productDealerPriceInput?.value) || 0,
      stock: parseFloat(stockRaw) || 0
    };
  }

  function syncBrandUiControls() {
    if (showKayaLogoCheckbox) showKayaLogoCheckbox.checked = brandSettings.showLogo;
    if (showStickerPriceCheckbox) showStickerPriceCheckbox.checked = brandSettings.showPrice;
  }

  syncBrandUiControls();

  // Team Cloud Sync UI & Logic
  function getCurrentSyncMeta() {
    if (typeof Storage !== 'undefined' && typeof Storage.getSyncMeta === 'function') {
      return Storage.getSyncMeta();
    }
    try {
      return JSON.parse(localStorage.getItem('townstore_cloud_sync_meta_v1') || '{}');
    } catch (_) {
      return {};
    }
  }

  function saveCurrentSyncMeta(meta) {
    if (typeof Storage !== 'undefined' && typeof Storage.setSyncMeta === 'function') {
      Storage.setSyncMeta(meta);
      return;
    }
    try {
      localStorage.setItem('townstore_cloud_sync_meta_v1', JSON.stringify(meta || {}));
    } catch (_) {}
  }

  function renderCloudSyncStatus(extraMsg = '') {
    if (!cloudSyncStatusSpan) return;
    const meta = getCurrentSyncMeta();
    const timeText = meta.updatedAt
      ? new Date(meta.updatedAt).toLocaleString('bn-BD')
      : 'এখনও সিঙ্ক হয়নি';
    const byText = meta.updatedBy ? ` (${meta.updatedBy})` : '';
    cloudSyncStatusSpan.textContent = `সর্বশেষ ক্লাউড আপডেট: ${timeText}${byText}${extraMsg ? ' — ' + extraMsg : ''}`;
  }

  if (syncUserNameInput) {
    const initMeta = getCurrentSyncMeta();
    if (initMeta.updatedBy) syncUserNameInput.value = initMeta.updatedBy;
    syncUserNameInput.addEventListener('change', () => {
      const m = getCurrentSyncMeta();
      const val = syncUserNameInput.value.trim();
      if (val) {
        saveCurrentSyncMeta({ ...m, updatedBy: val });
        renderCloudSyncStatus();
      }
    });
  }

  async function handleCloudLoadClick() {
    if (products.length > 0) {
      const ok = confirm(
        'ক্লাউড থেকে লোড করলে বর্তমান লোকাল পণ্য ও ক্যাটাগরি লিস্ট ক্লাউডের সর্বশেষ ডেটা দিয়ে আপডেট হবে। আপনি কি নিশ্চিত?'
      );
      if (!ok) return;
    }

    renderCloudSyncStatus('লোড হচ্ছে...');
    try {
      const endpoint =
        typeof CLOUD_SYNC_CONFIG !== 'undefined' && CLOUD_SYNC_CONFIG.endpoint
          ? CLOUD_SYNC_CONFIG.endpoint
          : 'https://townstore-sync.info-townstore.workers.dev/state';
      const storeKey =
        typeof CLOUD_SYNC_CONFIG !== 'undefined' && CLOUD_SYNC_CONFIG.storeKey
          ? CLOUD_SYNC_CONFIG.storeKey
          : 'townstore_main';

      const res = await fetch(`${endpoint}?store=${encodeURIComponent(storeKey)}&t=${Date.now()}`, {
        cache: 'no-store'
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        renderCloudSyncStatus('লোড ব্যর্থ হয়েছে');
        alert(json.error || 'ক্লাউড থেকে ডেটা আনা যায়নি।');
        return;
      }

      const cloudData = json.data && typeof json.data === 'object' ? json.data : {};
      let parsedProducts = [];

      if (typeof cloudData[PRODUCTS_STORAGE_KEY] === 'string') {
        parsedProducts = JSON.parse(cloudData[PRODUCTS_STORAGE_KEY] || '[]');
      } else if (Array.isArray(cloudData[PRODUCTS_STORAGE_KEY])) {
        parsedProducts = cloudData[PRODUCTS_STORAGE_KEY];
      } else if (typeof cloudData.townstore_products_v1 === 'string') {
        parsedProducts = JSON.parse(cloudData.townstore_products_v1 || '[]');
      } else if (Array.isArray(cloudData.townstore_products_v1)) {
        parsedProducts = cloudData.townstore_products_v1;
      }

      if (typeof applyCloudSnapshot === 'function') {
        applyCloudSnapshot(cloudData);
      }

      saveProductsSafe(Array.isArray(parsedProducts) ? parsedProducts : []);
      saveCurrentSyncMeta({
        updatedAt: json.updatedAt || new Date().toISOString(),
        updatedBy: json.updatedBy || 'Cloud'
      });

      products = loadProductsSafe();
      brandSettings = loadBrandSettingsSafe();
      selectedIds.clear();
      syncBrandUiControls();
      refreshCategoryUI();
      renderProducts(searchInput?.value || '');
      renderCloudSyncStatus('সফলভাবে লোড হয়েছে');
      alert('ক্লাউড থেকে সর্বশেষ পণ্য ও ক্যাটাগরি লোড হয়েছে!');
    } catch (err) {
      renderCloudSyncStatus('লোড ব্যর্থ হয়েছে');
      alert('নেটওয়ার্ক ত্রুটি: ' + (err?.message || err));
    }
  }

  async function handleCloudSaveClick(force = false) {
    // সেভ করার আগে বর্তমান লিস্ট লোকাল স্টোরেজে নিশ্চিত করি
    saveProductsSafe(products);

    const meta = getCurrentSyncMeta();
    const updatedBy = (syncUserNameInput?.value || meta.updatedBy || 'Team Member').trim();

    renderCloudSyncStatus('সেভ হচ্ছে...');
    try {
      const result =
        typeof Storage !== 'undefined' && typeof Storage.syncNow === 'function'
          ? await Storage.syncNow({
              updatedBy,
              baseUpdatedAt: meta.updatedAt || null,
              force
            })
          : null;

      if (!result) {
        renderCloudSyncStatus('সেভ ব্যর্থ হয়েছে');
        alert('সিঙ্ক মডিউল পাওয়া যায়নি।');
        return;
      }

      if (result.conflict && !force) {
        renderCloudSyncStatus('কনফ্লিক্ট পাওয়া গেছে!');
        const overwrite = confirm(
          `সতর্কতা: আপনি লোড করার পর অন্য কেউ (${result.serverUpdatedBy || 'Unknown'}) ক্লাউডে আপডেট করেছেন।\n\n` +
          `আপনি কি তবুও নিজের ডেটা দিয়ে ক্লাউড ওভাররাইট করতে চান? (Cancel চাপলে আগে 'ক্লাউড থেকে লোড করুন' চাপুন)`
        );
        if (overwrite) {
          return handleCloudSaveClick(true);
        }
        return;
      }

      if (!result.ok) {
        renderCloudSyncStatus('সেভ ব্যর্থ হয়েছে');
        alert(result.error || 'ক্লাউডে সেভ করা যায়নি।');
        return;
      }

      renderCloudSyncStatus('সফলভাবে ক্লাউডে সেভ হয়েছে');
      alert('পণ্য ও ক্যাটাগরি সফলভাবে ক্লাউডে সেভ হয়েছে!');
    } catch (err) {
      renderCloudSyncStatus('সেভ ব্যর্থ হয়েছে');
      alert('নেটওয়ার্ক ত্রুটি: ' + (err?.message || err));
    }
  }

  btnCloudLoad?.addEventListener('click', handleCloudLoadClick);
  btnCloudSave?.addEventListener('click', () => handleCloudSaveClick(false));

  function updateBrandSettings() {
    brandSettings = {
      ...brandSettings,
      showLogo: showKayaLogoCheckbox ? showKayaLogoCheckbox.checked : true,
      showPrice: showStickerPriceCheckbox ? showStickerPriceCheckbox.checked : true,
      kayaLogo: brandSettings.kayaLogo || DEFAULT_LOGO
    };
    saveBrandSettingsSafe(brandSettings);
  }

  showKayaLogoCheckbox?.addEventListener('change', updateBrandSettings);
  showStickerPriceCheckbox?.addEventListener('change', updateBrandSettings);

  kayaLogoUploadInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      brandSettings.kayaLogo = reader.result;
      saveBrandSettingsSafe(brandSettings);
      alert('Kaya লোগো আপডেট হয়েছে!');
    };
    reader.readAsDataURL(file);
  });

  resetLogoBtn?.addEventListener('click', () => {
    brandSettings.kayaLogo = DEFAULT_LOGO;
    saveBrandSettingsSafe(brandSettings);
    if (kayaLogoUploadInput) kayaLogoUploadInput.value = '';
    alert('ডিফল্ট KAYA লোগো রিসেট হয়েছে।');
  });

  // Sticker size preset helper
  stickerSizeSelect?.addEventListener('change', () => {
    const val = stickerSizeSelect.value;
    if (val === 'size-a4-grid') {
      if (paperSizeSelect) paperSizeSelect.value = 'A4 portrait';
      if (stickerColsInput) stickerColsInput.value = 3;
      if (stickerHeightMmInput) stickerHeightMmInput.value = 34;
    } else if (val === 'size-b5-grid') {
      if (paperSizeSelect) paperSizeSelect.value = '176mm 250mm';
      if (stickerColsInput) stickerColsInput.value = 3;
      if (stickerHeightMmInput) stickerHeightMmInput.value = 30;
    } else if (val === 'size-b5-36') {
      if (paperSizeSelect) paperSizeSelect.value = '176mm 250mm';
      if (stickerColsInput) stickerColsInput.value = 4;
      if (stickerHeightMmInput) stickerHeightMmInput.value = 25;
    } else if (val === 'size-50x30') {
      if (stickerColsInput) stickerColsInput.value = 2;
      if (stickerHeightMmInput) stickerHeightMmInput.value = 32;
    } else {
      if (stickerColsInput) stickerColsInput.value = 3;
      if (stickerHeightMmInput) stickerHeightMmInput.value = 28;
    }
  });

  generateSkuBtn?.addEventListener('click', () => {
    if (productSkuInput) {
      productSkuInput.value = generateUniqueSku(productBrandInput?.value || 'Kaya');
    }
  });

  function resetProductForm() {
    productForm?.reset();
    setFormValues({
      id: '',
      name: '',
      category: '',
      subcategory: '',
      unitQty: '',
      unit: '',
      sku: '',
      brand: 'Kaya',
      buyPrice: 0,
      sellPrice: 0,
      dealerPrice: 0,
      stock: 0
    });
    if (formTitle) formTitle.textContent = 'নতুন পণ্য যোগ করুন';
    if (saveProductBtn) saveProductBtn.textContent = 'পণ্য সেভ করুন';
    if (cancelEditBtn) cancelEditBtn.classList.add('hidden');
  }

  cancelEditBtn?.addEventListener('click', resetProductForm);

  function refreshCategoryFilterOptions() {
    if (!filterCategorySelect) return;
    const currentVal = filterCategorySelect.value;
    const categories = Array.from(
      new Set(
        products
          .map((p) => String(p.category || '').trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, 'bn'));

    filterCategorySelect.innerHTML =
      '<option value="">সব ক্যাটাগরি</option>' +
      '<option value="__UNCATEGORIZED__">ক্যাটাগরি ছাড়া (CSV পুরনো পণ্য)</option>' +
      categories
        .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
        .join('');

    if (Array.from(filterCategorySelect.options).some((opt) => opt.value === currentVal)) {
      filterCategorySelect.value = currentVal;
    }
  }

  function refreshCategoryDatalists() {
    const catList = document.getElementById('category-suggestions');
    const subList = document.getElementById('subcategory-suggestions');

    if (catList) {
      const existingCats = Array.from(catList.querySelectorAll('option')).map((o) => o.value);
      const productCats = products.map((p) => String(p.category || '').trim()).filter(Boolean);
      const allCats = Array.from(new Set([...existingCats, ...productCats])).sort((a, b) =>
        a.localeCompare(b, 'bn')
      );
      catList.innerHTML = allCats.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
    }

    if (subList) {
      const existingSubs = Array.from(subList.querySelectorAll('option')).map((o) => o.value);
      const productSubs = products.map((p) => String(p.subcategory || '').trim()).filter(Boolean);
      const allSubs = Array.from(new Set([...existingSubs, ...productSubs])).sort((a, b) =>
        a.localeCompare(b, 'bn')
      );
      subList.innerHTML = allSubs.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
    }
  }

  function refreshCategoryUI() {
    refreshCategoryFilterOptions();
    refreshCategoryDatalists();
  }

  // Add / Update Product
  productForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = readFormValues();

    if (!data.name) {
      alert('পণ্যের নাম লিখুন।');
      return;
    }

    const editId = (productIdInput?.value || '').trim();
    if (editId) {
      const old = products.find((item) => String(item.id) === editId) || {};
      const changes = Object.keys(data)
        .filter((k) => k !== 'id' && String(old[k] ?? '') !== String(data[k] ?? ''))
        .map((k) => `${k}: ${old[k] ?? ''} → ${data[k] ?? ''}`);
      if (changes.length) window.tsLog?.('এডিট', data.name, changes.join(', '));
      products = products.map((item) =>
        String(item.id) === editId
          ? { ...item, ...data }
          : item
      );
    } else {
      const duplicate = products.find(
        (item) => String(item.sku || '').toLowerCase() === data.sku.toLowerCase()
      );
      if (duplicate) {
        alert(`"${data.sku}" SKU কোডটি ইতিমধ্যে তালিকায় আছে। অন্য SKU দিন।`);
        return;
      }
      products.unshift({
        id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ...data
      });
      window.tsLog?.('নতুন পণ্য', data.name, data.sku);
    }

    saveProductsSafe(products);
    refreshCategoryUI();
    renderProducts(searchInput?.value || '');
    resetProductForm();
  });

  function updateSelectionSummary() {
    if (selectedProductsCountSpan) {
      selectedProductsCountSpan.textContent = selectedIds.size;
    }
  }

  function getFilteredProducts(filterText = '') {
    const query = String(filterText || '').trim().toLowerCase();
    const selectedCategory = filterCategorySelect?.value || '';

    return products
      .filter((p) => {
        const cat = String(p.category || '').trim();
        const sub = String(p.subcategory || '').trim();
        const unitStr = formatUnitDisplay(p).toLowerCase();

        if (selectedCategory === '__UNCATEGORIZED__' && (cat || sub)) {
          return false;
        }
        if (selectedCategory && selectedCategory !== '__UNCATEGORIZED__' && cat !== selectedCategory) {
          return false;
        }

        if (!query) return true;
        return (
          String(p.name || '').toLowerCase().includes(query) ||
          String(p.sku || '').toLowerCase().includes(query) ||
          String(p.brand || '').toLowerCase().includes(query) ||
          cat.toLowerCase().includes(query) ||
          sub.toLowerCase().includes(query) ||
          unitStr.includes(query)
        );
      })
      .sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), ['bn', 'en'], {
          sensitivity: 'base'
        })
      );
  }

  // Render Products Table
  // পণ্যের তালিকার পেজিনেশন: ডিফল্ট ১০টি; pageSize 0 মানে সব
  let pageSize = 10;
  let currentPage = 1;
  let lastFilterKey = '';
  let pageItems = [];
  const pager = document.createElement('div');
  pager.className = 'no-print';
  pager.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:12px';
  pager.innerHTML = `
    <label>প্রতি পেজে
      <select data-role="size" style="padding:6px 8px;border-radius:6px;border:1px solid #cbd5e1">
        <option value="10">10</option><option value="20">20</option><option value="50">50</option>
        <option value="100">100</option><option value="0">সব</option>
      </select>
    </label>
    <span data-role="info"></span>
    <span style="display:flex;gap:8px;align-items:center">
      <button type="button" class="btn-secondary btn-small" data-role="prev">‹ আগের</button>
      <span data-role="page"></span>
      <button type="button" class="btn-secondary btn-small" data-role="next">পরের ›</button>
    </span>`;
  productListBody?.closest('table')?.insertAdjacentElement('afterend', pager);
  const pagerEl = (role) => pager.querySelector(`[data-role="${role}"]`);
  pagerEl('size').addEventListener('change', (e) => {
    pageSize = Number(e.target.value);
    currentPage = 1;
    renderProducts(searchInput?.value || '');
  });
  pagerEl('prev').addEventListener('click', () => { currentPage--; renderProducts(searchInput?.value || ''); });
  pagerEl('next').addEventListener('click', () => { currentPage++; renderProducts(searchInput?.value || ''); });

  function paginate(filtered, filterText) {
    // সার্চ বা ক্যাটাগরি বদলালে প্রথম পেজে ফেরা
    const key = `${filterText}|${filterCategorySelect?.value || ''}`;
    if (key !== lastFilterKey) currentPage = 1;
    lastFilterKey = key;
    const size = pageSize || filtered.length || 1;
    const pages = Math.max(1, Math.ceil(filtered.length / size));
    currentPage = Math.min(Math.max(1, currentPage), pages);
    const start = (currentPage - 1) * size;
    pageItems = filtered.slice(start, start + size);
    pagerEl('info').textContent = filtered.length
      ? `মোট ${filtered.length}টির মধ্যে ${start + 1}–${start + pageItems.length}`
      : '';
    pagerEl('page').textContent = `পেজ ${currentPage} / ${pages}`;
    pagerEl('prev').disabled = currentPage <= 1;
    pagerEl('next').disabled = currentPage >= pages;
    return pageItems;
  }

  function renderProducts(filterText = '') {
    const filtered = getFilteredProducts(filterText);
    const visible = paginate(filtered, filterText);

    if (productCountSpan) {
      productCountSpan.textContent = filtered.length;
    }

    if (!productListBody) return;

    if (filtered.length === 0) {
      productListBody.innerHTML =
        '<tr><td colspan="11" class="empty-msg">কোনো পণ্য পাওয়া যায়নি</td></tr>';
      if (selectAllProductsCheckbox) selectAllProductsCheckbox.checked = false;
      updateSelectionSummary();
      return;
    }

    if (selectAllProductsCheckbox) {
      selectAllProductsCheckbox.checked = visible.every((p) => selectedIds.has(String(p.id)));
    }

    productListBody.innerHTML = visible
      .map((p) => {
        const buyVal = Number(p.buyPrice ?? p.buy_price ?? 0) || 0;
        const sellVal = Number(p.sellPrice ?? p.sell_price ?? 0) || 0;
        const stockVal = Number(p.stock ?? p.current_stock ?? 0) || 0;
        const checkedAttr = selectedIds.has(String(p.id)) ? 'checked' : '';

        return `
          <tr>
            <td>
              <input
                type="checkbox"
                ${checkedAttr}
                onchange="toggleProductSelection('${escapeHtml(p.id)}', this.checked)"
              />
            </td>
            <td><strong>${escapeHtml(p.sku)}</strong></td>
            <td>${escapeHtml(p.name)}</td>
            <td>${formatCategoryDisplay(p)}</td>
            <td>${escapeHtml(formatUnitDisplay(p))}</td>
            <td>৳${buyVal}</td>
            <td><strong>৳${sellVal}</strong></td>
            <td>৳${Number(p.dealerPrice ?? p.dealer_price ?? 0) || 0}</td>
            <td>${stockVal}</td>
            <td>
              <button type="button" class="btn-success btn-small sticker-add" data-sid="${escapeHtml(p.id)}" onclick="addToPrintQueue('${escapeHtml(p.id)}')">+ স্টিকার</button>
            </td>
            <td>
              <button type="button" class="btn-small" onclick="editProduct('${escapeHtml(p.id)}')">এডিট</button>
              <button type="button" class="btn-danger" onclick="deleteProduct('${escapeHtml(p.id)}')">ডিলিট</button>
            </td>
          </tr>
        `;
      })
      .join('');

    markQueuedButtons();
    updateSelectionSummary();
  }

  window.toggleProductSelection = (id, isChecked) => {
    const key = String(id);
    if (isChecked) selectedIds.add(key);
    else selectedIds.delete(key);
    renderProducts(searchInput?.value || '');
  };

  selectAllProductsCheckbox?.addEventListener('change', (e) => {
    // উপরের টিক শুধু এই পেজের পণ্য সিলেক্ট করে
    if (e.target.checked) {
      pageItems.forEach((p) => selectedIds.add(String(p.id)));
    } else {
      pageItems.forEach((p) => selectedIds.delete(String(p.id)));
    }
    renderProducts(searchInput?.value || '');
  });

  selectUncategorizedBtn?.addEventListener('click', () => {
    selectedIds.clear();
    products.forEach((p) => {
      if (!String(p.category || '').trim() && !String(p.subcategory || '').trim()) {
        selectedIds.add(String(p.id));
      }
    });
    renderProducts(searchInput?.value || '');
  });

  clearSelectionBtn?.addEventListener('click', () => {
    selectedIds.clear();
    renderProducts(searchInput?.value || '');
  });

  applyBulkCategoryBtn?.addEventListener('click', () => {
    const newCat = (bulkAssignCategoryInput?.value || '').trim();
    const newSub = (bulkAssignSubcategoryInput?.value || '').trim();

    if (selectedIds.size === 0) {
      alert('আগে তালিকা থেকে অন্তত একটি পণ্য সিলেক্ট করুন।');
      return;
    }
    if (!newCat && !newSub) {
      alert('অন্তত ক্যাটাগরি বা সাব-ক্যাটাগরি লিখুন।');
      return;
    }

    products = products.map((p) => {
      if (!selectedIds.has(String(p.id))) return p;
      return {
        ...p,
        category: newCat || p.category || '',
        subcategory: newSub !== '' ? newSub : (p.subcategory || '')
      };
    });

    window.tsLog?.('ক্যাটাগরি বদল', `${selectedIds.size}টি পণ্য`, [newCat, newSub].filter(Boolean).join(' / '));
    saveProductsSafe(products);
    refreshCategoryUI();
    renderProducts(searchInput?.value || '');
    alert(`${selectedIds.size}টি পণ্যের ক্যাটাগরি/সাব-ক্যাটাগরি আপডেট হয়েছে!`);
  });

  searchInput?.addEventListener('input', (e) => {
    renderProducts(e.target.value);
  });

  filterCategorySelect?.addEventListener('change', () => {
    renderProducts(searchInput?.value || '');
  });

  // Edit Product - Populate all fields cleanly
  window.editProduct = (id) => {
    const p = products.find(
      (item) => String(item.id) === String(id) || String(item.sku) === String(id)
    );
    if (!p) return;

    const detected = detectUnitFromText(p.name);
    const buyVal = Number(p.buyPrice ?? p.buy_price ?? p.cost ?? 0) || 0;
    const sellVal = Number(p.sellPrice ?? p.sell_price ?? p.price ?? 0) || 0;
    const stockVal = Number(p.stock ?? p.current_stock ?? p.qty ?? 0) || 0;

    setFormValues({
      id: p.id || '',
      name: p.name || '',
      category: p.category || '',
      subcategory: p.subcategory || '',
      unitQty: p.unitQty ?? p.unit_qty ?? detected.unitQty ?? '',
      unit: p.unit || detected.unit || '',
      sku: p.sku || '',
      brand: p.brand || 'Kaya',
      buyPrice: buyVal,
      sellPrice: sellVal,
      dealerPrice: Number(p.dealerPrice ?? p.dealer_price ?? 0) || 0,
      stock: stockVal
    });

    if (formTitle) formTitle.textContent = 'পণ্য এডিট করুন';
    if (saveProductBtn) saveProductBtn.textContent = 'আপডেট সেভ করুন';
    if (cancelEditBtn) cancelEditBtn.classList.remove('hidden');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.deleteProduct = (id) => {
    if (!confirm('আপনি কি এই পণ্যটি তালিকা থেকে মুছে ফেলতে চান?')) return;
    const gone = products.find((item) => String(item.id) === String(id));
    window.tsLog?.('মুছে ফেলা', gone?.name, gone?.sku);
    products = products.filter((item) => String(item.id) !== String(id));
    selectedIds.delete(String(id));
    saveProductsSafe(products);
    refreshCategoryUI();
    renderProducts(searchInput?.value || '');
  };

  // CSV Parsing & Mapping
  function parseCsvRows(text) {
    const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    const delimiter =
      (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';

    const rows = [];
    let currentRow = [];
    let currentCell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const nextChar = text[i + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if ((char === '\n' || (char === '\r' && nextChar === '\n')) && !inQuotes) {
        if (char === '\r') i++;
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else if (char === '\r' && !inQuotes) {
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += char;
      }
    }

    if (currentCell.length > 0 || currentRow.length > 0) {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) {
        rows.push(currentRow);
      }
    }

    return rows;
  }

  function mapCsvRowsToProducts(rows, defaultBrand = 'Kaya', skuPrefix = 'KY') {
    if (!Array.isArray(rows) || rows.length === 0) return [];

    let startIndex = 0;
    const firstColLower = String(rows[0][0] || '').trim().toLowerCase();
    const secondColLower = String(rows[0][1] || '').trim().toLowerCase();
    if (
      firstColLower === 'sku' ||
      firstColLower === 'barcode' ||
      firstColLower === 'code' ||
      secondColLower === 'name'
    ) {
      startIndex = 1;
    }

    const mapped = [];
    for (let i = startIndex; i < rows.length; i++) {
      const r = rows[i];
      const rawSku = String(r[0] || '').trim();
      const rawName = String(r[1] || '').trim();
      const rawBrand = String(r[2] || '').trim();
      const rawBuy = parseFloat(String(r[3] || '0').replace(/[^0-9.]/g, '')) || 0;
      const rawSell = parseFloat(String(r[4] || '0').replace(/[^0-9.]/g, '')) || 0;
      const rawStock = parseFloat(String(r[5] || '0').replace(/[^0-9.-]/g, '')) || 0;
      const rawCategory = String(r[6] || '').trim();
      const rawSubcategory = String(r[7] || '').trim();
      const rawUnitQty = String(r[8] || '').trim();
      const rawUnit = String(r[9] || '').trim();

      if (!rawName && !rawSku) continue;
      if (rawSku.toLowerCase() === 'sku' && rawName.toLowerCase() === 'name') continue;
      if (
        rawSku.toLowerCase().includes('direct csv export') ||
        rawName.toLowerCase().includes('direct csv export')
      ) {
        continue;
      }

      const finalBrand = rawBrand || defaultBrand || 'Kaya';
      const finalSku = rawSku || `${skuPrefix}-${2000 + i}`;
      const finalName = rawName || `Product ${finalSku}`;
      const detected = detectUnitFromText(finalName);

      mapped.push({
        sku: finalSku,
        name: finalName,
        brand: finalBrand,
        buyPrice: rawBuy,
        sellPrice: rawSell,
        stock: rawStock,
        category: rawCategory,
        subcategory: rawSubcategory,
        unitQty: rawUnitQty !== '' ? (parseFloat(rawUnitQty) || '') : detected.unitQty,
        unit: rawUnit || detected.unit
      });
    }

    return mapped;
  }

  downloadSampleCsvBtn?.addEventListener('click', () => {
    const sampleCsv =
      '\uFEFFsku,name,brand,buy_price,sell_price,stock,category,subcategory,unit_qty,unit\n' +
      'KY-1001,A2 Milk 1L,Kaya,95,110,13,পানীয় ও দুগ্ধজাত,দুধ,1,লিটার\n' +
      'KY-1002,Black Sesame 100gm,Kaya,60,80,25,মসলা ও শুকনো খাবার,বীজ,100,গ্রাম\n' +
      'TS-2001,Islamic History Book,None,100,130,10,বই ও স্টেশনারি,ইসলামিক বই,1,পিস';
    const blob = new Blob([sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'townstore-products-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  function renderCsvPreviewTable() {
    if (csvPreviewCount) csvPreviewCount.textContent = pendingCsvItems.length;
    if (!csvPreviewBody) return;

    csvPreviewBody.innerHTML = pendingCsvItems
      .map(
        (item, idx) => `
          <tr>
            <td>${escapeHtml(item.sku)}</td>
            <td>${escapeHtml(item.name)}</td>
            <td>${formatCategoryDisplay(item)}</td>
            <td>${escapeHtml(formatUnitDisplay(item))}</td>
            <td>৳${item.buyPrice}</td>
            <td>৳${item.sellPrice}</td>
            <td>${item.stock}</td>
            <td><button type="button" class="btn-danger btn-small" onclick="removePendingCsvRow(${idx})">×</button></td>
          </tr>
        `
      )
      .join('');
  }

  applyCsvBulkCatBtn?.addEventListener('click', () => {
    const cat = (csvBulkCategoryInput?.value || '').trim();
    const sub = (csvBulkSubcategoryInput?.value || '').trim();
    if (!cat && !sub) {
      alert('আগে ক্যাটাগরি বা সাব-ক্যাটাগরি লিখুন।');
      return;
    }
    pendingCsvItems = pendingCsvItems.map((item) => ({
      ...item,
      category: cat || item.category || '',
      subcategory: sub !== '' ? sub : (item.subcategory || '')
    }));
    renderCsvPreviewTable();
  });

  csvFileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = String(event.target?.result || '').replace(/^\uFEFF/, '');
        const rows = parseCsvRows(text);
        const brandChoice = csvDefaultBrand?.value || 'Kaya';
        const skuPrefix = brandChoice === 'Kaya' ? 'KY' : 'TS';
        pendingCsvItems = mapCsvRowsToProducts(rows, brandChoice, skuPrefix);

        if (pendingCsvItems.length === 0) {
          alert('CSV ফাইল থেকে কোনো বৈধ পণ্য পাওয়া যায়নি।');
          return;
        }

        renderCsvPreviewTable();
        if (csvPreviewSection) csvPreviewSection.classList.remove('hidden');
      } catch (err) {
        console.error(err);
        alert('CSV ফাইলটি পড়তে সমস্যা হয়েছে।');
      }
    };
    reader.readAsText(file, 'UTF-8');
  });

  window.removePendingCsvRow = (idx) => {
    pendingCsvItems.splice(idx, 1);
    if (pendingCsvItems.length === 0) {
      if (csvPreviewSection) csvPreviewSection.classList.add('hidden');
      return;
    }
    renderCsvPreviewTable();
  };

  confirmCsvImportBtn?.addEventListener('click', () => {
    if (pendingCsvItems.length === 0) return;

    const existingMap = new Map(products.map((p) => [String(p.sku || '').toLowerCase(), p]));
    pendingCsvItems.forEach((item, idx) => {
      const key = item.sku.toLowerCase();
      const prev = existingMap.get(key);
      existingMap.set(key, {
        id: prev ? prev.id : `csv_${Date.now()}_${idx}`,
        name: item.name,
        sku: item.sku,
        brand: item.brand,
        buyPrice: item.buyPrice,
        sellPrice: item.sellPrice,
        stock: item.stock,
        category: item.category || prev?.category || '',
        subcategory: item.subcategory || prev?.subcategory || '',
        unitQty: item.unitQty !== '' ? item.unitQty : (prev?.unitQty ?? ''),
        unit: item.unit || prev?.unit || ''
      });
    });

    window.tsLog?.('CSV ইমপোর্ট', `${pendingCsvItems.length}টি পণ্য`, pendingCsvItems.map((i) => i.sku).join(', ').slice(0, 300));
    products = Array.from(existingMap.values());
    saveProductsSafe(products);
    refreshCategoryUI();
    renderProducts(searchInput?.value || '');
    pendingCsvItems = [];
    if (csvFileInput) csvFileInput.value = '';
    if (csvPreviewSection) csvPreviewSection.classList.add('hidden');
    alert('CSV থেকে পণ্যগুলো তালিকায় যুক্ত হয়েছে!');
  });

  cancelCsvImportBtn?.addEventListener('click', () => {
    pendingCsvItems = [];
    if (csvFileInput) csvFileInput.value = '';
    if (csvPreviewSection) csvPreviewSection.classList.add('hidden');
  });

  // Live CSV Sync (Manual button or explicit user action)
  async function syncProductsFromLiveCsv(showAlert = true) {
    const url = (liveCsvUrlInput?.value || 'data/products.csv').trim();
    if (!url) return;

    try {
      const rawText = await fetchCsvTextSafe(url);
      const cleanText = String(rawText || '').replace(/^\uFEFF/, '').trim();
      if (!cleanText) {
        if (showAlert) alert('CSV ফাইলটি খালি পাওয়া গেছে।');
        return;
      }

      const rows = parseCsvRows(cleanText);
      const brandChoice = csvDefaultBrand?.value || 'Kaya';
      const skuPrefix = brandChoice === 'Kaya' ? 'KY' : 'TS';
      const importedItems = mapCsvRowsToProducts(rows, brandChoice, skuPrefix);

      if (importedItems.length === 0) {
        if (showAlert) alert('CSV ফাইল থেকে কোনো বৈধ পণ্যের তথ্য পাওয়া যায়নি।');
        return;
      }

      const existingBySku = new Map(products.map((p) => [String(p.sku || '').toLowerCase(), p]));

      const mergedProducts = importedItems.map((item, idx) => {
        const existing = existingBySku.get(item.sku.toLowerCase());
        const hasCustomName =
          existing &&
          existing.name &&
          !String(existing.name).startsWith('[?????') &&
          !String(existing.name).startsWith('Product ');

        return {
          id: existing ? existing.id : `prod_${Date.now()}_${idx}`,
          name: hasCustomName ? existing.name : item.name,
          sku: item.sku,
          brand: existing?.brand || item.brand,
          buyPrice: item.buyPrice || existing?.buyPrice || 0,
          sellPrice: item.sellPrice || existing?.sellPrice || 0,
          stock: item.stock ?? existing?.stock ?? 0,
          category: existing?.category || item.category || '',
          subcategory: existing?.subcategory || item.subcategory || '',
          unitQty: existing?.unitQty ?? item.unitQty ?? '',
          unit: existing?.unit || item.unit || ''
        };
      });

      const importedSkuSet = new Set(importedItems.map((i) => i.sku.toLowerCase()));
      const manualOnlyProducts = products.filter(
        (p) => !importedSkuSet.has(String(p.sku || '').toLowerCase())
      );

      products = [...mergedProducts, ...manualOnlyProducts];
      saveProductsSafe(products);
      refreshCategoryUI();
      renderProducts(searchInput?.value || '');

      if (showAlert) {
        alert(`${importedItems.length}টি পণ্য লাইভ CSV থেকে আপডেট হয়েছে!`);
      }
    } catch (err) {
      console.error(err);
      if (showAlert) {
        alert(`CSV সিঙ্ক করা যায়নি: ${err.message}`);
      }
    }
  }

  syncLiveCsvBtn?.addEventListener('click', () => syncProductsFromLiveCsv(true));

  // Sticker Queue & Editable Mfg/Exp Dates
  window.addToPrintQueue = (id) => {
    const p = products.find((item) => String(item.id) === String(id));
    if (!p) return;

    const sellVal = Number(p.sellPrice ?? p.sell_price ?? 0) || 0;
    const dates = getDefaultMfgExp();
    const existing = printQueue.find((q) => String(q.id) === String(id));
    if (existing) {
      existing.qty += 1;
    } else {
      printQueue.push({
        id: p.id,
        name: p.name,
        sku: p.sku,
        sellPrice: sellVal,
        brand: p.brand,
        qty: 1,
        mfg: readNoDate().includes(p.sku) ? '' : dates.mfg,
        exp: readNoDate().includes(p.sku) ? '' : dates.exp
      });
    }
    renderPrintQueue();
    showStickerToast(`✓ ${p.name} — স্টিকার যোগ হয়েছে (${printQueue.find((q) => String(q.id) === String(id)).qty}টি)`);
  };

  // কিউতে থাকা পণ্যের বাটনে সংখ্যা দেখায়; কিউ থেকে বাদ দিলে আগের অবস্থায় ফেরে
  function markQueuedButtons() {
    productListBody?.querySelectorAll('.sticker-add').forEach((btn) => {
      const item = printQueue.find((q) => String(q.id) === btn.dataset.sid);
      btn.textContent = item ? `✓ যোগ হয়েছে (${item.qty})` : '+ স্টিকার';
      btn.classList.toggle('queued', !!item);
    });
  }

  let toastTimer;
  function showStickerToast(message) {
    let toast = document.getElementById('sticker-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'sticker-toast';
      toast.className = 'no-print';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  }

  window.updateQueueQty = (id, newQty) => {
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    const item = printQueue.find((q) => String(q.id) === String(id));
    if (item) {
      item.qty = qty;
      renderPrintQueue();
    }
  };

  // যেসব পণ্যের মেয়াদ নেই (যেমন বই)
  function readNoDate() {
    try { return JSON.parse(localStorage.getItem('ts_no_date_skus') || '[]'); } catch (_) { return []; }
  }

  window.toggleNoDate = (id, on) => {
    const item = printQueue.find((q) => String(q.id) === String(id));
    if (!item) return;
    const dates = getDefaultMfgExp();
    item.mfg = on ? '' : dates.mfg;
    item.exp = on ? '' : dates.exp;
    const list = readNoDate().filter((sku) => sku !== item.sku);
    if (on) list.push(item.sku);
    try { localStorage.setItem('ts_no_date_skus', JSON.stringify(list)); } catch (_) {}
    renderPrintQueue();
  };

  window.updateQueueDate = (id, field, val) => {
    const item = printQueue.find((q) => String(q.id) === String(id));
    if (!item) return;
    item[field] = String(val || '').trim();
  };

  window.removeFromQueue = (id) => {
    printQueue = printQueue.filter((q) => String(q.id) !== String(id));
    renderPrintQueue();
  };

  clearQueueBtn?.addEventListener('click', () => {
    printQueue = [];
    renderPrintQueue();
  });

  // স্টিকারে DD/MM/YYYY, ক্যালেন্ডারে YYYY-MM-DD
  const toPickerDate = (v) => {
    const m = String(v || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  };
  window.fromPickerDate = (v) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : '');

  function renderPrintQueue() {
    if (!printQueueBody) return;
    markQueuedButtons();

    const totalStickers = printQueue.reduce((sum, item) => sum + (item.qty || 0), 0);
    if (totalStickersCount) {
      totalStickersCount.innerHTML = `মোট স্টিকার: <strong>${totalStickers}</strong> টি`;
    }

    if (printQueue.length === 0) {
      printQueueBody.innerHTML =
        '<tr><td colspan="3" class="empty-msg">নিচের তালিকা থেকে "+ স্টিকার" বাটনে ক্লিক করে যোগ করুন</td></tr>';
      return;
    }

    printQueueBody.innerHTML = printQueue
      .map(
        (item) => `
          <tr>
            <td>
              <strong>${escapeHtml(item.name)}</strong><br>
              <small style="color:#64748b">${escapeHtml(item.sku)}</small>
              <label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:13px;">
                <input type="checkbox" ${!item.mfg && !item.exp ? 'checked' : ''}
                  onchange="toggleNoDate('${escapeHtml(item.id)}', this.checked)" /> মেয়াদ নেই (তারিখ ছাপা হবে না)
              </label>
              <div class="date-inline-inputs">
                ${['mfg', 'exp'].map((f) => `<label style="display:flex;flex-direction:column;font-size:12px;">${f === 'mfg' ? 'Mfg (উৎপাদন)' : 'Exp (মেয়াদ)'}
                  <input type="date" value="${toPickerDate(item[f])}" onclick="this.showPicker?.()"
                    onchange="updateQueueDate('${escapeHtml(item.id)}', '${f}', fromPickerDate(this.value))" />
                </label>`).join('')}
              </div>
            </td>
            <td>
              <input type="number" class="queue-qty-input" min="1" value="${item.qty}"
                onchange="updateQueueQty('${escapeHtml(item.id)}', this.value)" />
            </td>
            <td>
              <button type="button" class="btn-danger" onclick="removeFromQueue('${escapeHtml(item.id)}')">×</button>
            </td>
          </tr>
        `
      )
      .join('');
  }

  // Print Stickers (A4 / Custom Multi-Row Grid)
  printStickersBtn?.addEventListener('click', () => {
    if (printQueue.length === 0) {
      alert('প্রিন্ট করার জন্য অন্তত একটি পণ্য স্টিকার কিউতে যোগ করুন।');
      return;
    }

    const showLogo = showKayaLogoCheckbox ? showKayaLogoCheckbox.checked : true;
    const showPrice = showStickerPriceCheckbox ? showStickerPriceCheckbox.checked : true;
    const showDates = showMfgExpCheckbox ? showMfgExpCheckbox.checked : true;

    const cols = Math.max(1, Math.min(6, parseInt(stickerColsInput?.value, 10) || 3));
    const rowHeightMm = Math.max(18, Math.min(90, parseInt(stickerHeightMmInput?.value, 10) || 34));
    const paperSize = paperSizeSelect?.value || 'A4 portrait';
    // স্টিকারের মাপ (mm): পেজের চওড়া থেকে দুই পাশের 6mm মার্জিন বাদ
    const pageWidths = { 'A4 portrait': 210, 'A4 landscape': 297, '176mm 250mm': 176, 'Letter portrait': 215.9 };
    const labelW = stickerSizeSelect?.value === 'size-50x30' ? 50 : 38;
    const sheetW = pageWidths[paperSize] ? pageWidths[paperSize] - 12 : cols * labelW;
    const gapMm = 0; // বক্সগুলো লাগানো, এক দাগে কাটা যায়
    // একেকটি গ্রুপের (লোগো সহ / লোগো ছাড়া) স্টিকারের মাপ
    const layoutFor = (colCount, heightMm, withLogo) => {
      const padMm = Math.max(2, Math.min(2.8, heightMm * 0.09)); // বর্ডার থেকে ফাঁকা, হাতে কাটার সুবিধার জন্য
      const innerW = (sheetW - gapMm * (colCount - 1)) / colCount - 2 * padMm;
      const innerH = heightMm - 2 * padMm;
      const logoW = Math.min(innerH * 0.66, innerW * 0.33); // ডিফল্ট লোগোর অনুপাত ≈ 0.65
      // বারকোডই লেখার সর্বোচ্চ চওড়া
      const barW = innerW - (withLogo ? logoW + 3.4 - (padMm - 1.6) - (0.8 - 1.1) : 1.4 - 2 * (padMm - 1.2));
      // ডানের লেখা লোগোর উপর থেকে নিচ পর্যন্তই থাকবে (ডিফল্ট লোগো 100 × 154)
      const textH = withLogo ? Math.min(innerH, logoW * 1.54) : innerH;
      // উপর-নিচের ফাঁকা ৩০% কম, সেই জায়গায় লেখা বড় হয়
      // লোগো সহ স্টিকারে বর্ডার থেকে লেখা প্রায় ১.৬ মিমি দূরে
      const vPadMm = withLogo ? 1.4 : (padMm + (innerH - textH) / 2) * 0.7;
      const bodyH = heightMm - 2 * vPadMm;
      return { cols: colCount, heightMm, padMm, vPadMm, logoW, barW, bodyH, barH: bodyH * 0.165 };
    };
    // লোগো ছাড়া: B5-এ ৫ কলাম × ৮ সারি = ৪০টি; অন্য কাগজে এক কলাম বেশি
    const isLabelRoll = stickerSizeSelect?.value === 'size-50x30';
    const isB5 = paperSize === '176mm 250mm';
    const logoLayout = layoutFor(cols, rowHeightMm, true);
    const plainLayout = layoutFor(
      isLabelRoll ? cols : isB5 ? 5 : Math.min(6, cols + 1),
      !isLabelRoll && isB5 ? 28.7 : rowHeightMm,
      false
    );

    let dynamicPageStyle = document.getElementById('dynamic-print-page-style');
    if (!dynamicPageStyle) {
      dynamicPageStyle = document.createElement('style');
      dynamicPageStyle.id = 'dynamic-print-page-style';
      document.head.appendChild(dynamicPageStyle);
    }
    dynamicPageStyle.textContent =
      paperSize === 'auto'
        ? '@media print { @page { size: auto; margin: 4mm; } }'
        : `@media print { @page { size: ${paperSize}; margin: 6mm; } }`;

    const cardsHtml = { logo: '', plain: '' };
    const barcodeRenderTasks = [];
    let counter = 0;

    printQueue.forEach((item) => {
      const count = Math.max(1, parseInt(item.qty, 10) || 1);
      for (let i = 0; i < count; i++) {
        counter++;
        const svgId = `barcode-svg-${counter}`;

        const hasLogo = showLogo && item.brand === 'Kaya';
        const activeLogoSrc =
          typeof brandSettings.kayaLogo === 'string' && brandSettings.kayaLogo.trim()
            ? brandSettings.kayaLogo.trim()
            : DEFAULT_LOGO;
        const leftHtml = hasLogo
          ? `<div class="sticker-left"><img src="${activeLogoSrc}" alt="Kaya" onerror="this.onerror=null;this.src='${DEFAULT_LOGO}';" /></div>`
          : '';

        // দাম সব সময় দুই দশমিকসহ (যেমন 400.00)
        const priceVal = Number(item.sellPrice || 0).toFixed(2);
        // ফাঁকা তারিখের লাইন ছাপা হবে না
        const datesHtml = showDates
          ? [['Mfg', item.mfg], ['Exp', item.exp]]
              .filter(([, v]) => v)
              .map(([k, v]) => `<div class="sticker-meta-line"><span>${k}:</span><span>${escapeHtml(v)}</span></div>`)
              .join('')
          : '';
        const priceHtml = showPrice
          ? `<div class="sticker-price-line"><span>Price: ${priceVal} BDT</span></div>`
          : '';

        cardsHtml[hasLogo ? 'logo' : 'plain'] += `
          <div class="sticker-card${hasLogo ? '' : ' no-logo'}${datesHtml ? '' : ' no-dates'}">
            ${leftHtml}
            <div class="sticker-right">
              <div class="sticker-prod-name">${escapeHtml(item.name)}</div>
              <div class="sticker-barcode-wrap"><svg id="${svgId}" class="sticker-barcode-svg"></svg></div>
              <div class="sticker-sku">${escapeHtml(item.sku)}</div>
              ${datesHtml}
              ${priceHtml}
            </div>
          </div>
        `;

        barcodeRenderTasks.push({ svgId, sku: String(item.sku || '000000') });
      }
    });

    const sheetHtml = (cards, l, kind) => cards
      ? `<div class="sticker-sheet" data-kind="${kind}" style="width:${sheetW}mm; --sticker-cols:${l.cols}; --sticker-height:${l.heightMm}mm; --sticker-gap:${gapMm}mm; --sticker-pad:${l.padMm}mm; --sticker-vpad:${l.vPadMm.toFixed(2)}mm; --logo-w:${l.logoW.toFixed(2)}mm; --body-h:${l.bodyH.toFixed(2)}mm; --bar-w:${l.barW.toFixed(2)}mm; --bar-h:${l.barH.toFixed(2)}mm;">${cards}</div>`
      : '';
    const stickersHtml = sheetHtml(cardsHtml.logo, logoLayout, 'logo') + sheetHtml(cardsHtml.plain, plainLayout, 'plain');
    if (!printArea) return;
    printArea.innerHTML = stickersHtml;

    barcodeRenderTasks.forEach((task) => {
      if (typeof JsBarcode === 'function') {
        JsBarcode(`#${task.svgId}`, task.sku, {
          format: 'CODE128',
          width: 2,
          height: 60,
          displayValue: false,
          margin: 0
        });
        // বার যেন পুরো চওড়া জুড়ে থাকে
        document.getElementById(task.svgId)?.setAttribute('preserveAspectRatio', 'none');
      }
    });

    printArea.querySelectorAll('.sticker-sheet').forEach((sheet) => {
      const l = sheet.dataset.kind === 'logo' ? logoLayout : plainLayout;
      fitStickers(sheet, l.bodyH, l.barW);
    });

    printQueue.forEach((item) => window.tsLog?.('স্টিকার প্রিন্ট', item.name, item.sku, Math.max(1, parseInt(item.qty, 10) || 1)));

    setTimeout(() => {
      window.print();
    }, 150);
  });

  // শব্দগুলোকে n লাইনে এমনভাবে ভাগ করা, যেন লাইনগুলো প্রায় সমান চওড়া হয়
  function balanceLines(words, n, widthOf) {
    if (n <= 1 || words.length <= 1) return [words.join(' ')];
    let best = null;
    for (let i = 1; i <= words.length - n + 1; i++) {
      const lines = [words.slice(0, i).join(' '), ...balanceLines(words.slice(i), n - 1, widthOf)];
      const widths = lines.map(widthOf);
      const score = Math.max(...widths) * 10 - Math.min(...widths);
      if (!best || score < best.score) best = { lines, score };
    }
    return best.lines;
  }

  // নাম center alignment: ফাঁক বা টান নেই; শুধু বেশি লম্বা হলে সব লাইন সমান অনুপাতে সরু হয়
  function centerName(spans, targetPx) {
    spans.forEach((span) => { span.style.wordSpacing = ''; span.style.transform = ''; });
    const widest = Math.max(...spans.map((span) => span.offsetWidth));
    if (widest <= targetPx) return;
    const scale = Math.max(0.8, targetPx / widest);
    spans.forEach((span) => { span.style.transform = `scaleX(${scale})`; });
  }

  // এক গ্রুপের সব স্টিকারে দাম, Mfg/Exp ও SKU-এর অক্ষর একই মাপের; কোনো লেখা বারকোডের বাইরে যায় না
  function fitStickers(sheet, bodyH, refMm) {
    printArea.classList.add('measuring');
    const toMm = 25.4 / 96;
    const refPx = refMm / toMm;
    const cards = Array.from(sheet.querySelectorAll('.sticker-card'));
    const set = (el, mm) => { el.style.fontSize = mm + 'mm'; };

    // শীটের সবচেয়ে চওড়া লেখাটি যে মাপে ধরে, সেই মাপ
    const commonSize = (selector, sample, maxMm, limitPx) => {
      const els = Array.from(sheet.querySelectorAll(selector));
      if (!els.length) return 0;
      const probe = els[0].cloneNode(true);
      probe.style.cssText = 'position:absolute;width:max-content;max-width:none;';
      els[0].parentNode.appendChild(probe);
      const widthOf = (html) => { probe.innerHTML = html; set(probe, maxMm); return probe.getBoundingClientRect().width; };
      const widest = Math.max(widthOf(sample), ...els.map((el) => widthOf(el.innerHTML)));
      probe.remove();
      return maxMm * Math.min(1, limitPx / widest);
    };

    // দাম বারকোডের ভেতরেই থাকে; অক্ষর সামান্য সরু করে মাপ বড় রাখা
    const priceSize = commonSize('.sticker-price-line', '<span>Price: 8888.00 BDT</span>', bodyH * 0.2, refPx * 0.97 / 0.92); // দাম সব সময় বারকোডের ভেতরে = CSS-এ দামের অক্ষর যতটা সরু
    const metaSize = commonSize('.sticker-meta-line', '<span>Mfg:</span><span>88/88/8888</span>',
      Math.min(bodyH * (sheet.dataset.kind === 'logo' ? 0.115 : 0.12), (priceSize || bodyH) * 0.82), refPx);
    const nameBase = bodyH * 0.18;
    const skuSize = Math.min(bodyH * 0.075, refPx * toMm * 0.1);

    cards.forEach((card) => {
      const right = card.querySelector('.sticker-right');
      const name = card.querySelector('.sticker-prod-name');
      const bar = card.querySelector('.sticker-barcode-wrap');
      const sku = card.querySelector('.sticker-sku');
      const metas = Array.from(card.querySelectorAll('.sticker-meta-line'));
      const price = card.querySelector('.sticker-price-line');
      const barPx = bar.clientWidth;

      set(sku, skuSize);
      metas.forEach((m) => set(m, metaSize));
      if (price) set(price, priceSize);

      // নাম: ১, ২ বা ৩ লাইন; অক্ষরের মাপ সব স্টিকারে সমান রাখার চেষ্টা
      const fullName = name.textContent.trim().replace(/\s+/g, ' ');
      const words = fullName.split(' ');
      set(name, nameBase);
      name.textContent = '';
      const probe = document.createElement('span');
      probe.style.whiteSpace = 'nowrap';
      probe.style.display = 'inline-block';
      name.appendChild(probe);
      const widthOf = (text) => { probe.textContent = text; return probe.offsetWidth; };

      let lines = [fullName];
      let nameSize = nameBase;
      const maxLines = Math.min(3, words.length);
      for (let n = 1; n <= Math.max(1, maxLines); n++) {
        lines = balanceLines(words, n, widthOf);
        const widest = Math.max(...lines.map(widthOf));
        // অক্ষর সামান্য সরু (সর্বোচ্চ ১২%) করে হলেও মাপ একই রাখা
        nameSize = nameBase * Math.min(1, barPx / (widest * 0.88));
        if (nameSize >= nameBase * (n === 1 ? 0.95 : 0.75)) break;
      }
      name.textContent = '';
      const nameSpans = lines.map((text) => {
        const line = document.createElement('div');
        line.className = 'sticker-line';
        const span = document.createElement('span');
        span.textContent = text;
        line.appendChild(span);
        name.appendChild(line);
        return span;
      });
      set(name, nameSize);

      // জায়গায় না ধরলে শুধু নাম ছোট হবে
      const usedHeight = () => [name, bar, sku, ...metas, price].filter(Boolean).reduce((sum, el) => {
        const st = getComputedStyle(el);
        return sum + el.offsetHeight + parseFloat(st.marginTop) + parseFloat(st.marginBottom);
      }, 0);
      while (usedHeight() > right.clientHeight && nameSize > bodyH * 0.14) {
        nameSize *= 0.95;
        set(name, nameSize);
      }
      // শেষ নিরাপত্তা: খুব কম উচ্চতার স্টিকারেও লেখা কাটা যাবে না
      let guard = 0;
      while (usedHeight() > right.clientHeight && guard++ < 30) {
        [name, sku, ...metas, price].filter(Boolean).forEach((el) => {
          el.style.fontSize = parseFloat(el.style.fontSize) * 0.97 + 'mm';
        });
      }

      centerName(nameSpans, barPx);

      // শুধু লোগো সহ স্টিকারে: দাম ঠিক বারকোডের সমান চওড়া পর্যন্ত ছড়ানো
      const priceSpan = price?.firstElementChild;
      if (priceSpan && bar && !card.classList.contains('no-logo') && priceSpan.offsetWidth) {
        priceSpan.style.transform = `scaleX(${Math.min(1.15, bar.clientWidth / priceSpan.offsetWidth)})`;
      }
    });
    printArea.classList.remove('measuring');
  }

  // Initial Render
  refreshCategoryUI();
  renderProducts();
  renderPrintQueue();
  renderCloudSyncStatus();

  // Do not overwrite local edits with stale cloud snapshot on load
  if (window.TownStoreCloudSync && typeof window.TownStoreCloudSync.pull === 'function') {
    window.TownStoreCloudSync.pull(false).then((res) => {
      if (res && res.changed) {
        products = loadProductsSafe();
        brandSettings = loadBrandSettingsSafe();
        syncBrandUiControls();
        refreshCategoryUI();
        renderProducts(searchInput?.value || '');
        renderCloudSyncStatus();
      }
    });
  }

  // Only run automatic CSV sync if user explicitly checked it and has no saved products yet
  if (autoSyncCsvCheckbox?.checked && products.length === 0) {
    syncProductsFromLiveCsv(false);
  }
});
