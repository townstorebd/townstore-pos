document.addEventListener('DOMContentLoaded', () => {
  // স্টেট ভেরিয়েবল
  let products = Storage.getProducts();
  let brandSettings = Storage.getBrandSettings();
  let printQueue = []; // { id, name, sku, sellPrice, brand, qty }
  let csvDraftItems = []; // CSV থেকে পার্স করা অস্থায়ী পণ্য তালিকা

  // DOM এলিমেন্ট
  const productForm = document.getElementById('product-form');
  const formTitle = document.getElementById('form-title');
  const productIdInput = document.getElementById('product-id');
  const productNameInput = document.getElementById('product-name');
  const productSkuInput = document.getElementById('product-sku');
  const productBrandInput = document.getElementById('product-brand');
  const buyPriceInput = document.getElementById('buy-price');
  const sellPriceInput = document.getElementById('sell-price');
  const stockQtyInput = document.getElementById('stock-qty');
  const cancelEditBtn = document.getElementById('cancel-edit-btn');
  const generateSkuBtn = document.getElementById('generate-sku-btn');

  const downloadSampleCsvBtn = document.getElementById('download-sample-csv-btn');
  const csvFileInput = document.getElementById('csv-file-input');
  const csvDefaultBrand = document.getElementById('csv-default-brand');
  const csvPreviewCard = document.getElementById('csv-preview-card');
  const csvPreviewCount = document.getElementById('csv-preview-count');
  const csvPreviewBody = document.getElementById('csv-preview-body');
  const confirmCsvImportBtn = document.getElementById('confirm-csv-import-btn');
  const cancelCsvImportBtn = document.getElementById('cancel-csv-import-btn');

  const productListBody = document.getElementById('product-list-body');
  const productCountSpan = document.getElementById('product-count');
  const searchInput = document.getElementById('search-product');

  const showKayaLogoCheckbox = document.getElementById('show-kaya-logo');
  const showStickerPriceCheckbox = document.getElementById('show-sticker-price');
  const kayaLogoUpload = document.getElementById('kaya-logo-upload');
  const resetLogoBtn = document.getElementById('reset-logo-btn');
  const stickerSizeSelect = document.getElementById('sticker-size');

  const printQueueBody = document.getElementById('print-queue-body');
  const totalStickersCount = document.getElementById('total-stickers-count');
  const clearQueueBtn = document.getElementById('clear-queue-btn');
  const printStickersBtn = document.getElementById('print-stickers-btn');
  const printArea = document.getElementById('print-area');

  // অটো SKU জেনারেটর
  function makeUniqueSku(prefix = 'KY') {
    let sku = '';
    let exists = true;
    while (exists) {
      const randomNum = Math.floor(100000 + Math.random() * 900000);
      sku = `${prefix}-${randomNum}`;
      exists =
        products.some((p) => p.sku.toLowerCase() === sku.toLowerCase()) ||
        csvDraftItems.some((d) => d.sku.toLowerCase() === sku.toLowerCase());
    }
    return sku;
  }

  generateSkuBtn.addEventListener('click', () => {
    const prefix = productBrandInput.value === 'Kaya' ? 'KY' : 'TS';
    productSkuInput.value = makeUniqueSku(prefix);
  });

  // পণ্য সেভ বা আপডেট করা
  productForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const id = productIdInput.value;
    const name = productNameInput.value.trim();
    const sku = productSkuInput.value.trim();
    const brand = productBrandInput.value;
    const buyPrice = parseFloat(buyPriceInput.value) || 0;
    const sellPrice = parseFloat(sellPriceInput.value) || 0;
    const stock = parseInt(stockQtyInput.value) || 0;

    const duplicate = products.find((p) => p.sku.toLowerCase() === sku.toLowerCase() && p.id !== id);
    if (duplicate) {
      alert(`"${sku}" বারকোডটি ইতিমধ্যে "${duplicate.name}" পণ্যে ব্যবহৃত হয়েছে!`);
      return;
    }

    if (id) {
      const index = products.findIndex((p) => p.id === id);
      if (index !== -1) {
        products[index] = { ...products[index], name, sku, brand, buyPrice, sellPrice, stock };
      }
    } else {
      const newProduct = {
        id: 'prod_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name,
        sku,
        brand,
        buyPrice,
        sellPrice,
        stock
      };
      products.unshift(newProduct);
    }

    Storage.saveProducts(products);
    resetForm();
    renderProducts(searchInput.value);
  });

  function resetForm() {
    productForm.reset();
    productIdInput.value = '';
    formTitle.textContent = 'নতুন পণ্য যোগ করুন';
    cancelEditBtn.classList.add('hidden');
  }

  cancelEditBtn.addEventListener('click', resetForm);

  // ==========================================
  // স্যাম্পল CSV ডাউনলোড ও CSV ইমপোর্ট
  // ==========================================
  downloadSampleCsvBtn.addEventListener('click', () => {
    const sampleRows = [
      ['sku', 'name', 'brand', 'buy_price', 'sell_price', 'stock'],
      ['KY-1001', 'খাঁটি সরিষার তেল ১ লিটার', 'Kaya', '240', '290', '25'],
      ['KY-1002', 'সুন্দরবনের প্রাকৃতিক মধু ৫০০ গ্রাম', 'Kaya', '380', '460', '15'],
      ['TS-2001', 'ইমপোর্টেড চকলেট প্যাক', 'None', '150', '195', '30']
    ];

    const csvContent =
      '\uFEFF' +
      sampleRows
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'townstore-sample-products.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  });

  csvFileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      const cleanText = text.replace(/^\uFEFF/, '').trim();
      if (!cleanText) {
        alert('CSV ফাইলটি খালি।');
        csvFileInput.value = '';
        return;
      }

      const rows = parseCsvRows(cleanText);
      const brandChoice = csvDefaultBrand.value;
      const skuPrefix = brandChoice === 'Kaya' ? 'KY' : 'TS';

      csvDraftItems = mapCsvRowsToProducts(rows, brandChoice, skuPrefix);

      if (csvDraftItems.length === 0) {
        alert('CSV ফাইল থেকে কোনো বৈধ পণ্যের তথ্য পাওয়া যায়নি।');
        csvFileInput.value = '';
        return;
      }

      renderCsvPreview();
    } catch (err) {
      console.error(err);
      alert('CSV ফাইলটি পড়তে সমস্যা হয়েছে। সঠিক CSV ফাইল নির্বাচন করুন।');
    }
  });

  function parseCsvRows(text) {
    // প্রথম নন-এম্পটি লাইন থেকে ডিলিমিটার (, বা ;) নির্ণয়
    const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';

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

  function mapCsvRowsToProducts(rows, defaultBrand, skuPrefix) {
    if (!rows || rows.length === 0) return [];

    // প্রথম লাইন হেডার কি না যাচাই
    const firstRowLower = rows[0].map((c) => c.toLowerCase());
    const hasHeader = firstRowLower.some((c) =>
      ['name', 'title', 'product', 'sku', 'barcode', 'price', 'sell_price', 'mrp', 'নাম', 'দাম', 'স্টক'].includes(c)
    );

    const colMap = {
      sku: -1,
      name: -1,
      brand: -1,
      buyPrice: -1,
      sellPrice: -1,
      stock: -1
    };

    let startIndex = 0;

    if (hasHeader) {
      startIndex = 1;
      firstRowLower.forEach((col, idx) => {
        if (['sku', 'barcode', 'code', 'বারকোড'].includes(col)) colMap.sku = idx;
        else if (['name', 'product', 'product_name', 'title', 'item', 'পণ্যের নাম', 'নাম'].includes(col)) colMap.name = idx;
        else if (['brand', 'ব্র্যান্ড'].includes(col)) colMap.brand = idx;
        else if (['buy_price', 'buy', 'cost', 'cost_price', 'ক্রয়মূল্য'].includes(col)) colMap.buyPrice = idx;
        else if (['sell_price', 'sell', 'price', 'mrp', 'sale_price', 'বিক্রয়মূল্য', 'দাম'].includes(col)) colMap.sellPrice = idx;
        else if (['stock', 'qty', 'quantity', 'স্টক'].includes(col)) colMap.stock = idx;
      });
    }

    const mapped = [];

    for (let i = startIndex; i < rows.length; i++) {
      const r = rows[i];
      let sku = '';
      let name = '';
      let brand = defaultBrand;
      let buyPrice = 0;
      let sellPrice = 0;
      let stock = 0;

      if (hasHeader) {
        sku = colMap.sku >= 0 ? (r[colMap.sku] || '').trim() : '';
        name = colMap.name >= 0 ? (r[colMap.name] || '').trim() : (r[0] || '').trim();
        const rawBrand = colMap.brand >= 0 ? (r[colMap.brand] || '').trim() : '';
        if (rawBrand) {
          brand = rawBrand.toLowerCase() === 'kaya' ? 'Kaya' : 'None';
        }
        buyPrice = colMap.buyPrice >= 0 ? parseNum(r[colMap.buyPrice]) : 0;
        sellPrice = colMap.sellPrice >= 0 ? parseNum(r[colMap.sellPrice]) : 0;
        stock = colMap.stock >= 0 ? parseInt(parseNum(r[colMap.stock])) || 0 : 0;
      } else {
        // হেডার না থাকলে ডিফল্ট কলাম ক্রম: sku, name, brand, buy_price, sell_price, stock
        sku = (r[0] || '').trim();
        name = (r[1] || '').trim();
        const rawBrand = (r[2] || '').trim();
        if (rawBrand) {
          brand = rawBrand.toLowerCase() === 'kaya' ? 'Kaya' : 'None';
        }
        buyPrice = parseNum(r[3]);
        sellPrice = parseNum(r[4]);
        stock = parseInt(parseNum(r[5])) || 0;
      }

      if (!name) continue;
      if (!sku) {
        sku = `${skuPrefix}-${1001 + products.length + mapped.length}`;
      }

      mapped.push({
        tempId: 'csv_' + i + '_' + Date.now(),
        sku,
        name,
        brand,
        buyPrice,
        sellPrice,
        stock
      });
    }

    return mapped;
  }
const syncLiveCsvBtn = document.getElementById('sync-live-csv-btn');
  const liveCsvUrlInput = document.getElementById('live-csv-url');
  const autoSyncCsvCheckbox = document.getElementById('auto-sync-csv');

  async function syncProductsFromLiveCsv(showAlert = true) {
    const url = (liveCsvUrlInput?.value || 'data/products.csv').trim();
    if (!url) return;

    try {
      const rawText = await Storage.fetchCsvFromUrl(url);
      const cleanText = rawText.replace(/^\uFEFF/, '').trim();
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

      // বিদ্যমান প্রোডাক্টের সাথে SKU মিলিয়ে আপডেট বা নতুন যোগ করা
      const existingBySku = new Map(products.map((p) => [p.sku.toLowerCase(), p]));

      const mergedProducts = importedItems.map((item, idx) => {
        const existing = existingBySku.get(item.sku.toLowerCase());
        return {
          id: existing ? existing.id : `prod_${Date.now()}_${idx}`,
          name: item.name,
          sku: item.sku,
          brand: item.brand,
          buyPrice: item.buyPrice > 0 ? item.buyPrice : (existing ? existing.buyPrice : 0),
          sellPrice: item.sellPrice,
          stock: item.stock
        };
      });

      // যেসব পণ্য CSV-তে নেই কিন্তু অ্যাপে ম্যানুয়ালি যুক্ত হয়েছিল, সেগুলো ধরে রাখা
      const importedSkuSet = new Set(importedItems.map((i) => i.sku.toLowerCase()));
      const manualOnlyProducts = products.filter((p) => !importedSkuSet.has(p.sku.toLowerCase()));

      products = [...mergedProducts, ...manualOnlyProducts];
      Storage.saveProducts(products);
      renderProducts(searchInput.value);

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

  if (syncLiveCsvBtn) {
    syncLiveCsvBtn.addEventListener('click', () => syncProductsFromLiveCsv(true));
  }

  // পেজ লোড হলে অটো সিঙ্ক চালু থাকলে ব্যাকগ্রাউন্ডে আপডেট নেওয়া
  if (autoSyncCsvCheckbox?.checked) {
    syncProductsFromLiveCsv(false);
  }
  function parseNum(val) {
    if (!val) return 0;
    const cleaned = String(val).replace(/[^0-9.]/g, '');
    return parseFloat(cleaned) || 0;
  }

  function renderCsvPreview() {
    csvPreviewCard.classList.remove('hidden');
    csvPreviewCount.textContent = csvDraftItems.length;

    csvPreviewBody.innerHTML = csvDraftItems
      .map(
        (item, index) => `
        <tr>
          <td><input type="text" value="${escapeHtml(item.sku)}" onchange="updateCsvDraftField(${index}, 'sku', this.value)" /></td>
          <td><input type="text" value="${escapeHtml(item.name)}" onchange="updateCsvDraftField(${index}, 'name', this.value)" /></td>
          <td>
            <select onchange="updateCsvDraftField(${index}, 'brand', this.value)">
              <option value="Kaya" ${item.brand === 'Kaya' ? 'selected' : ''}>Kaya</option>
              <option value="None" ${item.brand !== 'Kaya' ? 'selected' : ''}>ব্র্যান্ড ছাড়া</option>
            </select>
          </td>
          <td><input type="number" step="0.01" value="${item.buyPrice}" style="width:90px" onchange="updateCsvDraftField(${index}, 'buyPrice', this.value)" /></td>
          <td><input type="number" step="0.01" value="${item.sellPrice}" style="width:90px" onchange="updateCsvDraftField(${index}, 'sellPrice', this.value)" /></td>
          <td><input type="number" value="${item.stock}" style="width:80px" onchange="updateCsvDraftField(${index}, 'stock', this.value)" /></td>
          <td><button type="button" class="btn-danger" onclick="removeCsvDraftItem(${index})">×</button></td>
        </tr>
      `
      )
      .join('');
  }

  window.updateCsvDraftField = (index, field, value) => {
    if (!csvDraftItems[index]) return;
    if (field === 'buyPrice' || field === 'sellPrice') {
      csvDraftItems[index][field] = parseFloat(value) || 0;
    } else if (field === 'stock') {
      csvDraftItems[index][field] = parseInt(value) || 0;
    } else {
      csvDraftItems[index][field] = value.trim();
    }
  };

  window.removeCsvDraftItem = (index) => {
    csvDraftItems.splice(index, 1);
    if (csvDraftItems.length === 0) {
      closeCsvPreview();
    } else {
      renderCsvPreview();
    }
  };

  function closeCsvPreview() {
    csvDraftItems = [];
    csvFileInput.value = '';
    csvPreviewCard.classList.add('hidden');
    csvPreviewBody.innerHTML = '';
  }

  cancelCsvImportBtn.addEventListener('click', closeCsvPreview);

  confirmCsvImportBtn.addEventListener('click', () => {
    let addedCount = 0;

    csvDraftItems.forEach((draft, idx) => {
      if (!draft.name) return;

      let finalSku = draft.sku || makeUniqueSku(draft.brand === 'Kaya' ? 'KY' : 'TS');
      const duplicateSku = products.some((p) => p.sku.toLowerCase() === finalSku.toLowerCase());
      if (duplicateSku) {
        finalSku = `${finalSku}-${idx + 1}`;
      }

      products.unshift({
        id: 'prod_' + Date.now() + '_' + idx,
        name: draft.name,
        sku: finalSku,
        brand: draft.brand,
        buyPrice: draft.buyPrice,
        sellPrice: draft.sellPrice,
        stock: draft.stock
      });
      addedCount++;
    });

    Storage.saveProducts(products);
    renderProducts(searchInput.value);
    closeCsvPreview();
    alert(`${addedCount}টি পণ্য সফলভাবে তালিকায় যোগ করা হয়েছে!`);
  });

  // ==========================================
  // পণ্য তালিকা রেন্ডার ও স্টিকার প্রিন্ট
  // ==========================================
  function renderProducts(filterText = '') {
    const query = filterText.toLowerCase().trim();
    const filtered = products.filter(
      (p) => p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query)
    );

    productCountSpan.textContent = filtered.length;

    if (filtered.length === 0) {
      productListBody.innerHTML = `<tr><td colspan="8" class="empty-msg">কোনো পণ্য পাওয়া যায়নি</td></tr>`;
      return;
    }

    productListBody.innerHTML = filtered
      .map(
        (p) => `
        <tr>
          <td><strong>${escapeHtml(p.sku)}</strong></td>
          <td>${escapeHtml(p.name)}</td>
          <td>${p.brand === 'Kaya' ? 'Kaya' : '-'}</td>
          <td>৳${p.buyPrice}</td>
          <td><strong>৳${p.sellPrice}</strong></td>
          <td>${p.stock}</td>
          <td>
            <button type="button" class="btn-success btn-small" onclick="addToPrintQueue('${p.id}')">+ স্টিকার</button>
          </td>
          <td>
            <button type="button" class="btn-small" onclick="editProduct('${p.id}')">এডিট</button>
            <button type="button" class="btn-danger" onclick="deleteProduct('${p.id}')">ডিলিট</button>
          </td>
        </tr>
      `
      )
      .join('');
  }

  searchInput.addEventListener('input', (e) => {
    renderProducts(e.target.value);
  });

  window.editProduct = (id) => {
    const p = products.find((item) => item.id === id);
    if (!p) return;

    productIdInput.value = p.id;
    productNameInput.value = p.name;
    productSkuInput.value = p.sku;
    productBrandInput.value = p.brand || 'Kaya';
    buyPriceInput.value = p.buyPrice;
    sellPriceInput.value = p.sellPrice;
    stockQtyInput.value = p.stock;

    formTitle.textContent = 'পণ্য এডিট করুন';
    cancelEditBtn.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.deleteProduct = (id) => {
    if (!confirm('আপনি কি নিশ্চিতভাবে এই পণ্যটি মুছে ফেলতে চান?')) return;
    products = products.filter((p) => p.id !== id);
    printQueue = printQueue.filter((q) => q.id !== id);
    Storage.saveProducts(products);
    renderProducts(searchInput.value);
    renderPrintQueue();
  };
function getDefaultMfgExp() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const nextYy = String(now.getFullYear() + 1).slice(-2);
  return {
    mfg: `${dd}/${mm}/${yy}`,
    exp: `${dd}/${mm}/${nextYy}`
  };
}
  window.addToPrintQueue = (id) => {
    const p = products.find((item) => item.id === id);
    if (!p) return;

    const dates = getDefaultMfgExp();
    const existing = printQueue.find((q) => q.id === id);
    if (existing) {
      existing.qty += 1;
    } else {
      printQueue.push({
        id: p.id,
        name: p.name,
        sku: p.sku,
        sellPrice: p.sellPrice,
        brand: p.brand,
        qty: 1,
        mfg: dates.mfg,
        exp: dates.exp
      });
    }
    renderPrintQueue();
  };

  window.updateQueueQty = (id, val) => {
    const qty = parseInt(val);
    const item = printQueue.find((q) => q.id === id);
    if (!item) return;

    if (isNaN(qty) || qty <= 0) {
      printQueue = printQueue.filter((q) => q.id !== id);
    } else {
      item.qty = qty;
    }
    renderPrintQueue();
  };

  window.removeFromQueue = (id) => {
    printQueue = printQueue.filter((q) => q.id !== id);
    renderPrintQueue();
  };

  function renderPrintQueue() {
    if (printQueue.length === 0) {
      printQueueBody.innerHTML = `<tr><td colspan="3" class="empty-msg">নিচের তালিকা থেকে "+ স্টিকার" বাটনে ক্লিক করে যোগ করুন</td></tr>`;
      totalStickersCount.innerHTML = `মোট স্টিকার: <strong>0</strong> টি`;
      return;
    }

    let total = 0;
    printQueueBody.innerHTML = printQueue
      .map((item) => {
        total += item.qty;
        return `
          <tr>
            <td>${escapeHtml(item.name)} <br><small style="color:#64748b">${escapeHtml(item.sku)}</small></td>
            <td>
              <input type="number" class="queue-qty-input" min="1" value="${item.qty}"
                onchange="updateQueueQty('${item.id}', this.value)" />
            </td>
            <td>
              <button type="button" class="btn-danger" onclick="removeFromQueue('${item.id}')">×</button>
            </td>
          </tr>
        `;
      })
      .join('');

    totalStickersCount.innerHTML = `মোট স্টিকার: <strong>${total}</strong> টি`;
  }

  clearQueueBtn.addEventListener('click', () => {
    printQueue = [];
    renderPrintQueue();
  });

  kayaLogoUpload.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      brandSettings.kayaLogo = reader.result;
      Storage.saveBrandSettings(brandSettings);
      alert('Kaya লোগো সেভ হয়েছে!');
    };
    reader.readAsDataURL(file);
  });

  resetLogoBtn.addEventListener('click', () => {
    brandSettings.kayaLogo = DEFAULT_KAYA_SVG;
    Storage.saveBrandSettings(brandSettings);
    kayaLogoUpload.value = '';
    alert('ডিফল্ট Kaya লোগো সেট করা হয়েছে।');
  });

  printStickersBtn.addEventListener('click', () => {
    if (printQueue.length === 0) {
      alert('প্রিন্ট করার জন্য অন্তত একটি পণ্য স্টিকার কিউতে যোগ করুন।');
      return;
    }

    const showLogo = showKayaLogoCheckbox.checked;
    const showPrice = showStickerPriceCheckbox.checked;
    const sizeClass = stickerSizeSelect.value;

    let stickersHtml = `<div class="sticker-sheet ${sizeClass}">`;
    let barcodeRenderTasks = [];
    let counter = 0;

    printQueue.forEach((item) => {
      for (let i = 0; i < item.qty; i++) {
        counter++;
        const svgId = `barcode-svg-${counter}`;

        const logoHtml =
          showLogo && item.brand === 'Kaya'
            ? `<img src="${brandSettings.kayaLogo}" class="sticker-logo" alt="Kaya" />`
            : '';

        const priceHtml = showPrice ? `<div class="sticker-price">MRP: ৳${item.sellPrice}</div>` : '';

        stickersHtml += `
          <div class="sticker-item">
            ${logoHtml}
            <div class="sticker-title">${escapeHtml(item.name)}</div>
            <svg id="${svgId}" class="sticker-barcode-svg"></svg>
            ${priceHtml}
          </div>
        `;

        barcodeRenderTasks.push({ svgId, sku: item.sku });
      }
    });

    stickersHtml += `</div>`;
    printArea.innerHTML = stickersHtml;

    barcodeRenderTasks.forEach((task) => {
      JsBarcode(`#${task.svgId}`, task.sku, {
        format: 'CODE128',
        width: 1.6,
        height: 32,
        displayValue: true,
        fontSize: 11,
        margin: 0
      });
    });

    setTimeout(() => {
      window.print();
    }, 150);
  });

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  renderProducts();
  renderPrintQueue();
});
