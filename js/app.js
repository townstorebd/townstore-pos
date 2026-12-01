document.addEventListener('DOMContentLoaded', () => {
  // স্টেট ভেরিয়েবল
  let products = Storage.getProducts();
  let brandSettings = Storage.getBrandSettings();
  let printQueue = []; // { id, name, sku, sellPrice, brand, qty }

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
  generateSkuBtn.addEventListener('click', () => {
    const randomNum = Math.floor(100000 + Math.random() * 900000);
    productSkuInput.value = `KY-${randomNum}`;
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

    // একই SKU অন্য পণ্যে আছে কি না তা যাচাই
    const duplicate = products.find((p) => p.sku.toLowerCase() === sku.toLowerCase() && p.id !== id);
    if (duplicate) {
      alert(`"${sku}" বারকোডটি ইতিমধ্যে "${duplicate.name}" পণ্যে ব্যবহৃত হয়েছে!`);
      return;
    }

    if (id) {
      // এডিট মোড
      const index = products.findIndex((p) => p.id === id);
      if (index !== -1) {
        products[index] = { ...products[index], name, sku, brand, buyPrice, sellPrice, stock };
      }
    } else {
      // নতুন পণ্য
      const newProduct = {
        id: 'prod_' + Date.now(),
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

  // পণ্য তালিকা রেন্ডার করা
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

  // গ্লোবাল ফাংশন (এডিট, ডিলিট, স্টিকার কিউ)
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

  window.addToPrintQueue = (id) => {
    const p = products.find((item) => item.id === id);
    if (!p) return;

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
        qty: 1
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

  // Kaya লোগো আপলোড ও রিসেট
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

  // বারকোড স্টিকার প্রিন্ট জেনারেশন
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

        // লোগো অপশন চালু থাকলে এবং পণ্যটি Kaya ব্র্যান্ডের হলে লোগো দেখাবে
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

    // প্রতিটি SVG-তে বারকোড আঁকা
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

    // সামান্য বিরতি দিয়ে প্রিন্ট ডায়ালগ ওপেন করা যাতে ছবি ও SVG লোড হয়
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

  // প্রাথমিক রেন্ডার
  renderProducts();
  renderPrintQueue();
});
