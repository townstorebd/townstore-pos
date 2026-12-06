/**
 * TownStore Accounts Module — Phase 3
 * Storage persistence, bulk (g/ml/pcs) to packet/custom stock calculation,
 * and Purchase, Expense & Due entries.
 */
(function () {
  "use strict";

  const KEYS = {
    productsApp: "townstore_pos_products_v1",
    productsLegacy: "ts_products_v1",
    customers: "ts_customers_v1",
    purchases: "ts_purchases_v1",
    expenses: "ts_expenses_v1",
    dues: "ts_dues_v1",
    bulkStock: "ts_bulk_stock_v1"
  };

  const EXPENSE_CATEGORIES = [
    "দোকান ভাড়া",
    "বিদ্যুৎ ও ইন্টারনেট বিল",
    "কর্মচারী বেতন",
    "পরিবহন ও ডেলিভারি",
    "প্যাকেজিং ও ব্যাগ",
    "রক্ষণাবেক্ষণ ও মেরামত",
    "অন্যান্য খরচ"
  ];

  const $ = (id) => document.getElementById(id);

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function toNumber(val, decimals = 3) {
    if (typeof val === "number") {
      if (!Number.isFinite(val)) return 0;
      const factor = Math.pow(10, decimals);
      return Math.round(val * factor) / factor;
    }
    const bnDigits = "০১২৩৪৫৬৭৮৯";
    const normalized = String(val ?? "")
      .trim()
      .replace(/[০-৯]/g, (ch) => String(bnDigits.indexOf(ch)))
      .replace(/,/g, "")
      .replace(/[^\d.-]/g, "");
    const num = parseFloat(normalized);
    if (!Number.isFinite(num)) return 0;
    const factor = Math.pow(10, decimals);
    return Math.round(num * factor) / factor;
  }

  function cleanPhone(raw) {
    const bnDigits = "০১২৩৪৫৬৭৮৯";
    return String(raw ?? "")
      .replace(/[০-৯]/g, (ch) => String(bnDigits.indexOf(ch)))
      .replace(/\D/g, "");
  }

  function formatMoney(amount) {
    const n = Math.round(toNumber(amount, 2));
    return "৳ " + n.toLocaleString("en-US");
  }

  function formatQty(qty) {
    const n = toNumber(qty, 3);
    return n.toLocaleString("en-US", { maximumFractionDigits: 3 });
  }

  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"]/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    }[ch]));
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  /**
   * Convert a weight/volume/piece quantity into base units: g, ml, or pcs.
   * Examples:
   * - "1.5 kg" -> 1500 g
   * - "500 g" -> 500 g
   * - "2 l" -> 2000 ml
   * - "250 ml" -> 250 ml
   * - "12 pcs" -> 12 pcs
   */
  function toBaseUnits(amount, unit = "g") {
    const qty = Math.max(0, toNumber(amount, 4));
    const u = String(unit || "g").trim().toLowerCase();

    if (u === "kg" || u === "কেজি") {
      return { baseUnit: "g", baseQty: Math.round(qty * 1000) };
    }
    if (u === "g" || u === "gm" || u === "গ্রাম") {
      return { baseUnit: "g", baseQty: Math.round(qty) };
    }
    if (u === "l" || u === "ltr" || u === "লিটার") {
      return { baseUnit: "ml", baseQty: Math.round(qty * 1000) };
    }
    if (u === "ml" || u === "মিলি") {
      return { baseUnit: "ml", baseQty: Math.round(qty) };
    }
    return { baseUnit: "pcs", baseQty: toNumber(qty, 3) };
  }

  /**
   * Calculate how many packets/custom units can be formed from bulk base stock (g/ml/pcs),
   * plus remaining bulk stock and suggested POS stock update.
   */
  function calcBulkToPacket({ bulkQty, bulkUnit, packetSize, packetUnit }) {
    const bulk = toBaseUnits(bulkQty, bulkUnit);
    const pkt = toBaseUnits(packetSize, packetUnit);

    if (pkt.baseQty <= 0) {
      return {
        baseUnit: bulk.baseUnit,
        totalBaseQty: bulk.baseQty,
        packetsCount: 0,
        remainderBaseQty: bulk.baseQty,
        packetBaseSize: 0
      };
    }

    if (bulk.baseUnit === "pcs" || pkt.baseUnit === "pcs") {
      const packetsCount = Math.floor(bulk.baseQty / pkt.baseQty);
      const remainderBaseQty = toNumber(bulk.baseQty - packetsCount * pkt.baseQty, 3);
      return {
        baseUnit: "pcs",
        totalBaseQty: bulk.baseQty,
        packetsCount,
        remainderBaseQty,
        packetBaseSize: pkt.baseQty
      };
    }

    const packetsCount = Math.floor(bulk.baseQty / pkt.baseQty);
    const remainderBaseQty = Math.max(0, bulk.baseQty - packetsCount * pkt.baseQty);
    return {
      baseUnit: bulk.baseUnit,
      totalBaseQty: bulk.baseQty,
      packetsCount,
      remainderBaseQty,
      packetBaseSize: pkt.baseQty
    };
  }

  // --- State ---
  let products = [];
  let customers = {};
  let purchases = [];
  let expenses = [];
  let dues = [];
  let bulkStockMap = {};

  function normalizeProducts(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => {
        const name = String(item.name ?? item.n ?? "").trim();
        const sku = String(item.sku ?? item.b ?? item.barcode ?? "").trim();
        if (!name && !sku) return null;
        return {
          id: String(item.id ?? item.i ?? `p_${idx + 1}`),
          sku,
          name: name || `Product ${sku}`,
          size: String(item.size ?? item.s ?? ""),
          brand: String(item.brand ?? "TownStore"),
          costPrice: toNumber(item.costPrice ?? item.cost_price ?? item.buyPrice ?? 0, 2),
          sellPrice: toNumber(item.sellPrice ?? item.sell_price ?? item.p ?? 0, 2),
          stock: toNumber(item.stock ?? item.st ?? 0, 3)
        };
      })
      .filter(Boolean);
  }

  function loadAllState() {
    const appProds = readJSON(KEYS.productsApp, null);
    const legProds = readJSON(KEYS.productsLegacy, null);
    products = normalizeProducts(
      Array.isArray(appProds) && appProds.length ? appProds : (Array.isArray(legProds) ? legProds : [])
    );

    customers = readJSON(KEYS.customers, {});
    if (!customers || typeof customers !== "object") customers = {};

    purchases = readJSON(KEYS.purchases, []);
    if (!Array.isArray(purchases)) purchases = [];

    expenses = readJSON(KEYS.expenses, []);
    if (!Array.isArray(expenses)) expenses = [];

    dues = readJSON(KEYS.dues, []);
    if (!Array.isArray(dues)) dues = [];

    bulkStockMap = readJSON(KEYS.bulkStock, {});
    if (!bulkStockMap || typeof bulkStockMap !== "object") bulkStockMap = {};
  }

  function saveProducts() {
    const forApp = products.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      size: p.size,
      brand: p.brand,
      costPrice: p.costPrice,
      sellPrice: p.sellPrice,
      stock: p.stock
    }));
    writeJSON(KEYS.productsApp, forApp);

    const forLegacy = products.map((p, i) => ({
      i: i + 1,
      n: p.name,
      s: p.size,
      p: p.sellPrice,
      st: p.stock,
      b: p.sku
    }));
    writeJSON(KEYS.productsLegacy, forLegacy);
  }

  function saveAccountsState() {
    saveProducts();
    writeJSON(KEYS.customers, customers);
    writeJSON(KEYS.purchases, purchases);
    writeJSON(KEYS.expenses, expenses);
    writeJSON(KEYS.dues, dues);
    writeJSON(KEYS.bulkStock, bulkStockMap);
  }

  // --- Domain Actions ---

  /**
   * Record a purchase entry, update product stock & cost price,
   * and optionally create a supplier due record if unpaid/partial.
   */
  function addPurchase({ date, supplierName, supplierPhone, productId, qty, unitCost, paidAmount, note }) {
    const prod = products.find((p) => p.id === String(productId));
    const q = toNumber(qty, 3);
    const cost = toNumber(unitCost, 2);
    if (!prod || q <= 0) {
      return { ok: false, message: "সঠিক পণ্য ও পরিমাণ নির্বাচন করুন।" };
    }

    const totalCost = Math.round(q * cost);
    const paid = Math.min(totalCost, Math.max(0, toNumber(paidAmount, 2)));
    const dueAmt = Math.max(0, totalCost - paid);
    const phone = cleanPhone(supplierPhone);
    const supName = String(supplierName || "").trim() || "সাধারণ সাপ্লায়ার";

    // Update product stock and cost price
    prod.stock = toNumber(prod.stock + q, 3);
    if (cost > 0) prod.costPrice = cost;

    const entry = {
      id: "PUR-" + Date.now(),
      date: date || todayISO(),
      supplierName: supName,
      supplierPhone: phone,
      productId: prod.id,
      productName: prod.name,
      qty: q,
      unitCost: cost,
      totalCost,
      paidAmount: paid,
      dueAmount: dueAmt,
      note: String(note || "").trim()
    };
    purchases.unshift(entry);

    if (dueAmt > 0) {
      dues.unshift({
        id: "DUE-" + Date.now(),
        date: entry.date,
        partyType: "supplier",
        partyName: supName,
        partyPhone: phone,
        direction: "payable", // আমরা সাপ্লায়ারকে দেবো
        amount: dueAmt,
        paid: 0,
        balance: dueAmt,
        refId: entry.id,
        status: "due",
        note: `ক্রয় বাকি (${prod.name})`
      });
    }

    saveAccountsState();
    return { ok: true, entry };
  }

  /**
   * Add a granular category-based expense entry.
   */
  function addExpense({ date, category, amount, paymentMethod, note }) {
    const amt = toNumber(amount, 2);
    if (amt <= 0) {
      return { ok: false, message: "খরচের সঠিক পরিমাণ লিখুন।" };
    }

    const entry = {
      id: "EXP-" + Date.now(),
      date: date || todayISO(),
      category: String(category || "অন্যান্য খরচ").trim(),
      amount: Math.round(amt),
      paymentMethod: String(paymentMethod || "নগদ").trim(),
      note: String(note || "").trim()
    };
    expenses.unshift(entry);
    saveAccountsState();
    return { ok: true, entry };
  }

  /**
   * Add a manual customer or supplier due entry.
   * direction: "receivable" (গ্রাহকের কাছে পাবো) | "payable" (সাপ্লায়ারকে দেবো)
   */
  function addDue({ date, partyType, partyName, partyPhone, direction, amount, note }) {
    const amt = toNumber(amount, 2);
    const name = String(partyName || "").trim();
    if (!name || amt <= 0) {
      return { ok: false, message: "নাম ও বকেয়ার সঠিক টাকা লিখুন।" };
    }
    const phone = cleanPhone(partyPhone);
    const rounded = Math.round(amt);
    const dir = direction === "payable" ? "payable" : "receivable";

    const entry = {
      id: "DUE-" + Date.now(),
      date: date || todayISO(),
      partyType: partyType === "supplier" ? "supplier" : "customer",
      partyName: name,
      partyPhone: phone,
      direction: dir,
      amount: rounded,
      paid: 0,
      balance: rounded,
      status: "due",
      note: String(note || "").trim()
    };
    dues.unshift(entry);

    if (entry.partyType === "customer" && dir === "receivable") {
      const key = phone || name;
      const prev = customers[key] || { k: 0, s: 0, due: 0 };
      customers[key] = {
        n: name,
        ph: phone || prev.ph || "",
        a: prev.a || "",
        t: prev.t || "retail",
        k: prev.k || 0,
        s: prev.s || 0,
        due: toNumber((prev.due || 0) + rounded, 2)
      };
    }

    saveAccountsState();
    return { ok: true, entry };
  }

  /**
   * Settle (partially or fully) an existing due entry.
   */
  function settleDue(dueId, payAmount) {
    const item = dues.find((d) => d.id === dueId);
    if (!item) return { ok: false, message: "বাকির হিসাব পাওয়া যায়নি।" };

    const pay = Math.min(item.balance, Math.max(0, toNumber(payAmount, 2)));
    if (pay <= 0) return { ok: false, message: "পরিশোধের পরিমাণ ০-এর বেশি হতে হবে।" };

    item.paid = Math.round((item.paid || 0) + pay);
    item.balance = Math.max(0, Math.round(item.amount - item.paid));
    item.status = item.balance <= 0 ? "paid" : "partial";
    item.settledAt = todayISO();

    if (item.partyType === "customer" && item.direction === "receivable") {
      const key = item.partyPhone || item.partyName;
      if (customers[key]) {
        customers[key].due = Math.max(0, Math.round((customers[key].due || 0) - pay));
      }
    }

    saveAccountsState();
    return { ok: true, item };
  }

  /**
   * Apply bulk-to-packet calculation to a target product's POS stock
   * and store remaining bulk base quantity (g/ml/pcs).
   */
  function applyBulkConversion({ productId, bulkQty, bulkUnit, packetSize, packetUnit, addPacketsToStock = true }) {
    const prod = products.find((p) => p.id === String(productId));
    if (!prod) return { ok: false, message: "পণ্য নির্বাচন করুন।" };

    const calcResult = calcBulkToPacket({ bulkQty, bulkUnit, packetSize, packetUnit });
    if (calcResult.packetsCount <= 0) {
      return {
        ok: false,
        message: "নির্বাচিত বাল্ক পরিমাণ থেকে অন্তত ১টি প্যাকেট/ইউনিট তৈরি করা যাচ্ছে না।"
      };
    }

    if (addPacketsToStock) {
      prod.stock = toNumber(prod.stock + calcResult.packetsCount, 3);
    }

    bulkStockMap[prod.id] = {
      productName: prod.name,
      baseUnit: calcResult.baseUnit,
      remainderBaseQty: calcResult.remainderBaseQty,
      lastPacketsCreated: calcResult.packetsCount,
      updatedAt: todayISO()
    };

    saveAccountsState();
    return { ok: true, result: calcResult, product: prod };
  }

  // --- UI Mount & Rendering for Phase 3 ---

  function renderPanel(panelId, html) {
    const el = $(panelId);
    if (el) el.innerHTML = html;
  }

  function renderAllPanels() {
    renderPurchasePanel();
    renderBulkStockPanel();
    renderExpensePanel();
    renderDuePanel();
  }

  function renderPurchasePanel() {
    const prodOptions = products.length
      ? products.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (স্টক: ${formatQty(p.stock)})</option>`).join("")
      : `<option value="">কোনো পণ্য নেই</option>`;

    const rowsHtml = purchases.slice(0, 12).map((p) => `
      <tr>
        <td>${escapeHtml(p.date)}</td>
        <td><b>${escapeHtml(p.productName)}</b><div style="font-size:12px;color:var(--mu)">${escapeHtml(p.supplierName)}</div></td>
        <td>${formatQty(p.qty)}</td>
        <td>${formatMoney(p.totalCost)}</td>
        <td class="${p.dueAmount > 0 ? "neg-val" : "pos-val"}">${p.dueAmount > 0 ? "বাকি " + formatMoney(p.dueAmount) : "পরিশোধিত"}</td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center;color:var(--mu)">এখনো কোনো ক্রয় এন্ট্রি নেই</td></tr>`;

    renderPanel("purchase-panel", `
      <h2>ক্রয় এন্ট্রি (Purchase)</h2>
      <form id="pur-form" class="acc-form-grid">
        <div class="acc-field">
          <label for="pur-date">তারিখ</label>
          <input id="pur-date" type="date" value="${todayISO()}" required />
        </div>
        <div class="acc-field">
          <label for="pur-prod">পণ্য</label>
          <select id="pur-prod">${prodOptions}</select>
        </div>
        <div class="acc-field">
          <label for="pur-qty">পরিমাণ</label>
          <input id="pur-qty" type="text" inputmode="decimal" placeholder="যেমন: 10 বা 1.5" required />
        </div>
        <div class="acc-field">
          <label for="pur-cost">একক ক্রয়দাম (৳)</label>
          <input id="pur-cost" type="text" inputmode="decimal" placeholder="0" required />
        </div>
        <div class="acc-field">
          <label for="pur-sup">সাপ্লায়ারের নাম</label>
          <input id="pur-sup" type="text" placeholder="ঐচ্ছিক" />
        </div>
        <div class="acc-field">
          <label for="pur-paid">পরিশোধিত টাকা (৳)</label>
          <input id="pur-paid" type="text" inputmode="decimal" placeholder="বাকি থাকলে কম দিন" />
        </div>
        <div class="acc-field">
          <button type="submit" class="btn-sm">ক্রয় সংরক্ষণ করুন</button>
        </div>
      </form>
      <div id="pur-msg" style="font-size:13px;min-height:18px"></div>
      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr>
              <th>তারিখ</th>
              <th>পণ্য / সাপ্লায়ার</th>
              <th>পরিমাণ</th>
              <th>মোট</th>
              <th>অবস্থা</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `);

    $("pur-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const qty = toNumber($("pur-qty")?.value, 3);
      const unitCost = toNumber($("pur-cost")?.value, 2);
      const total = Math.round(qty * unitCost);
      const paidRaw = $("pur-paid")?.value;
      const paid = paidRaw === "" ? total : toNumber(paidRaw, 2);

      const res = addPurchase({
        date: $("pur-date")?.value,
        productId: $("pur-prod")?.value,
        qty,
        unitCost,
        supplierName: $("pur-sup")?.value,
        paidAmount: paid
      });

      const msgEl = $("pur-msg");
      if (!res.ok) {
        if (msgEl) { msgEl.textContent = res.message; msgEl.style.color = "var(--rd)"; }
        return;
      }
      if (msgEl) {
        msgEl.textContent = `ক্রয় সংরক্ষিত হয়েছে: ${res.entry.productName} (+${formatQty(res.entry.qty)})`;
        msgEl.style.color = "var(--gr)";
      }
      renderAllPanels();
      window.dispatchEvent(new CustomEvent("townstore:accounts-updated"));
    });
  }

  function renderBulkStockPanel() {
    const prodOptions = products.length
      ? products.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (প্যাকেট স্টক: ${formatQty(p.stock)})</option>`).join("")
      : `<option value="">কোনো পণ্য নেই</option>`;

    const bulkRows = Object.entries(bulkStockMap).map(([pid, info]) => `
      <tr>
        <td><b>${escapeHtml(info.productName)}</b></td>
        <td>${formatQty(info.lastPacketsCreated)}</td>
        <td>${formatQty(info.remainderBaseQty)} ${escapeHtml(info.baseUnit)}</td>
        <td>${escapeHtml(info.updatedAt || "")}</td>
      </tr>
    `).join("") || `<tr><td colspan="4" style="text-align:center;color:var(--mu)">এখনো কোনো বাল্ক-টু-প্যাকেট হিসাব হয়নি</td></tr>`;

    renderPanel("bulk-stock-panel", `
      <h2>বাল্ক (g / ml / pcs) থেকে প্যাকেট/কাস্টম স্টক</h2>
      <form id="bulk-form" class="acc-form-grid">
        <div class="acc-field">
          <label for="bulk-prod">পণ্য</label>
          <select id="bulk-prod">${prodOptions}</select>
        </div>
        <div class="acc-field">
          <label for="bulk-qty">বাল্ক পরিমাণ</label>
          <input id="bulk-qty" type="text" inputmode="decimal" placeholder="যেমন: 25 বা 5000" required />
        </div>
        <div class="acc-field">
          <label for="bulk-unit">বাল্ক একক</label>
          <select id="bulk-unit">
            <option value="kg">কেজি (kg → g)</option>
            <option value="g">গ্রাম (g)</option>
            <option value="l">লিটার (l → ml)</option>
            <option value="ml">মিলি (ml)</option>
            <option value="pcs">পিস (pcs)</option>
          </select>
        </div>
        <div class="acc-field">
          <label for="pkt-size">প্রতি প্যাকেট/কাস্টম সাইজ</label>
          <input id="pkt-size" type="text" inputmode="decimal" placeholder="যেমন: 500 বা 1.24" required />
        </div>
        <div class="acc-field">
          <label for="pkt-unit">প্যাকেট একক</label>
          <select id="pkt-unit">
            <option value="g">গ্রাম (g)</option>
            <option value="kg">কেজি (kg → g)</option>
            <option value="ml">মিলি (ml)</option>
            <option value="l">লিটার (l → ml)</option>
            <option value="pcs">পিস (pcs)</option>
          </select>
        </div>
        <div class="acc-field">
          <button type="submit" class="btn-sm">প্যাকেট স্টকে যোগ করুন</button>
        </div>
      </form>
      <div id="bulk-preview" style="font-size:13.5px;font-weight:600;color:var(--gr);min-height:20px"></div>
      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr>
              <th>পণ্য</th>
              <th>তৈরি প্যাকেট</th>
              <th>অবশিষ্ট বাল্ক</th>
              <th>আপডেট</th>
            </tr>
          </thead>
          <tbody>${bulkRows}</tbody>
        </table>
      </div>
    `);

    const updateLivePreview = () => {
      const r = calcBulkToPacket({
        bulkQty: $("bulk-qty")?.value,
        bulkUnit: $("bulk-unit")?.value,
        packetSize: $("pkt-size")?.value,
        packetUnit: $("pkt-unit")?.value
      });
      const prevEl = $("bulk-preview");
      if (!prevEl) return;
      if (r.packetsCount > 0) {
        prevEl.textContent = `হিসাব: মোট ${formatQty(r.totalBaseQty)} ${r.baseUnit} থেকে ${formatQty(r.packetsCount)} প্যাকেট/ইউনিট হবে (অবশিষ্ট ${formatQty(r.remainderBaseQty)} ${r.baseUnit})`;
        prevEl.style.color = "var(--gr)";
      } else {
        prevEl.textContent = "বাল্ক ও প্যাকেটের পরিমাণ দিলে হিসাব দেখাবে।";
        prevEl.style.color = "var(--mu)";
      }
    };

    ["bulk-qty", "bulk-unit", "pkt-size", "pkt-unit"].forEach((id) => {
      $(id)?.addEventListener("input", updateLivePreview);
      $(id)?.addEventListener("change", updateLivePreview);
    });

    $("bulk-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const res = applyBulkConversion({
        productId: $("bulk-prod")?.value,
        bulkQty: $("bulk-qty")?.value,
        bulkUnit: $("bulk-unit")?.value,
        packetSize: $("pkt-size")?.value,
        packetUnit: $("pkt-unit")?.value,
        addPacketsToStock: true
      });
      const prevEl = $("bulk-preview");
      if (!res.ok) {
        if (prevEl) { prevEl.textContent = res.message; prevEl.style.color = "var(--rd)"; }
        return;
      }
      renderAllPanels();
      const afterEl = $("bulk-preview");
      if (afterEl) {
        afterEl.textContent = `${res.product.name}-এর স্টকে +${formatQty(res.result.packetsCount)} প্যাকেট যোগ হয়েছে (অবশিষ্ট ${formatQty(res.result.remainderBaseQty)} ${res.result.baseUnit})।`;
        afterEl.style.color = "var(--gr)";
      }
      window.dispatchEvent(new CustomEvent("townstore:accounts-updated"));
    });
  }

  function renderExpensePanel() {
    const catOptions = EXPENSE_CATEGORIES
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join("");

    const rowsHtml = expenses.slice(0, 12).map((ex) => `
      <tr>
        <td>${escapeHtml(ex.date)}</td>
        <td><b>${escapeHtml(ex.category)}</b>${ex.note ? `<div style="font-size:12px;color:var(--mu)">${escapeHtml(ex.note)}</div>` : ""}</td>
        <td>${escapeHtml(ex.paymentMethod)}</td>
        <td class="neg-val">${formatMoney(ex.amount)}</td>
      </tr>
    `).join("") || `<tr><td colspan="4" style="text-align:center;color:var(--mu)">এখনো কোনো খরচ এন্ট্রি নেই</td></tr>`;

    renderPanel("expense-panel", `
      <h2>ক্যাটাগরিভিত্তিক খরচ (Expenses)</h2>
      <form id="exp-form" class="acc-form-grid">
        <div class="acc-field">
          <label for="exp-date">তারিখ</label>
          <input id="exp-date" type="date" value="${todayISO()}" required />
        </div>
        <div class="acc-field">
          <label for="exp-cat">খরচের খাত</label>
          <select id="exp-cat">${catOptions}</select>
        </div>
        <div class="acc-field">
          <label for="exp-amt">টাকার পরিমাণ (৳)</label>
          <input id="exp-amt" type="text" inputmode="decimal" placeholder="0" required />
        </div>
        <div class="acc-field">
          <label for="exp-pm">মাধ্যম</label>
          <select id="exp-pm">
            <option value="নগদ">নগদ</option>
            <option value="বিকাশ">বিকাশ</option>
            <option value="নগদ অ্যাপ">নগদ অ্যাপ</option>
            <option value="ব্যাংক">ব্যাংক</option>
          </select>
        </div>
        <div class="acc-field">
          <label for="exp-note">বিবরণ</label>
          <input id="exp-note" type="text" placeholder="ঐচ্ছিক নোট" />
        </div>
        <div class="acc-field">
          <button type="submit" class="btn-sm">খরচ যুক্ত করুন</button>
        </div>
      </form>
      <div id="exp-msg" style="font-size:13px;min-height:18px"></div>
      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr>
              <th>তারিখ</th>
              <th>খাত ও বিবরণ</th>
              <th>মাধ্যম</th>
              <th>খরচ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `);

    $("exp-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const res = addExpense({
        date: $("exp-date")?.value,
        category: $("exp-cat")?.value,
        amount: $("exp-amt")?.value,
        paymentMethod: $("exp-pm")?.value,
        note: $("exp-note")?.value
      });
      const msgEl = $("exp-msg");
      if (!res.ok) {
        if (msgEl) { msgEl.textContent = res.message; msgEl.style.color = "var(--rd)"; }
        return;
      }
      if (msgEl) {
        msgEl.textContent = `খরচ সংরক্ষিত: ${res.entry.category} (${formatMoney(res.entry.amount)})`;
        msgEl.style.color = "var(--gr)";
      }
      renderAllPanels();
      window.dispatchEvent(new CustomEvent("townstore:accounts-updated"));
    });
  }

  function renderDuePanel() {
    const rowsHtml = dues.slice(0, 15).map((d) => {
      const dirLabel = d.direction === "payable" ? "দেবো (সাপ্লায়ার)" : "পাবো (গ্রাহক)";
      const isSettled = d.balance <= 0;
      return `
        <tr>
          <td>${escapeHtml(d.date)}</td>
          <td><b>${escapeHtml(d.partyName)}</b>${d.partyPhone ? `<div style="font-size:12px;color:var(--mu)">${escapeHtml(d.partyPhone)}</div>` : ""}</td>
          <td>${dirLabel}</td>
          <td class="${isSettled ? "pos-val" : "neg-val"}">${formatMoney(d.balance)}</td>
          <td>
            ${isSettled
              ? `<span class="pos-val">পরিশোধিত</span>`
              : `<button type="button" class="btn-sm outline" data-settle-id="${escapeHtml(d.id)}" data-bal="${d.balance}">পরিশোধ</button>`}
          </td>
        </tr>
      `;
    }).join("") || `<tr><td colspan="5" style="text-align:center;color:var(--mu)">কোনো বাকির হিসাব নেই</td></tr>`;

    renderPanel("due-panel", `
      <h2>বাকি হিসাব (Customer & Supplier Due)</h2>
      <form id="due-form" class="acc-form-grid">
        <div class="acc-field">
          <label for="due-date">তারিখ</label>
          <input id="due-date" type="date" value="${todayISO()}" required />
        </div>
        <div class="acc-field">
          <label for="due-dir">ধরন</label>
          <select id="due-dir">
            <option value="receivable">গ্রাহকের কাছে পাবো</option>
            <option value="payable">সাপ্লায়ারকে দেবো</option>
          </select>
        </div>
        <div class="acc-field">
          <label for="due-name">নাম</label>
          <input id="due-name" type="text" placeholder="গ্রাহক বা সাপ্লায়ারের নাম" required />
        </div>
        <div class="acc-field">
          <label for="due-phone">ফোন নম্বর</label>
          <input id="due-phone" type="text" inputmode="tel" placeholder="01XXXXXXXXX" />
        </div>
        <div class="acc-field">
          <label for="due-amt">বাকি টাকা (৳)</label>
          <input id="due-amt" type="text" inputmode="decimal" placeholder="0" required />
        </div>
        <div class="acc-field">
          <label for="due-note">নোট</label>
          <input id="due-note" type="text" placeholder="ঐচ্ছিক" />
        </div>
        <div class="acc-field">
          <button type="submit" class="btn-sm">বাকি যুক্ত করুন</button>
        </div>
      </form>
      <div id="due-msg" style="font-size:13px;min-height:18px"></div>
      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr>
              <th>তারিখ</th>
              <th>নাম ও ফোন</th>
              <th>হিসাব</th>
              <th>বকেয়া</th>
              <th>একশন</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `);

    $("due-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const dir = $("due-dir")?.value || "receivable";
      const res = addDue({
        date: $("due-date")?.value,
        partyType: dir === "payable" ? "supplier" : "customer",
        partyName: $("due-name")?.value,
        partyPhone: $("due-phone")?.value,
        direction: dir,
        amount: $("due-amt")?.value,
        note: $("due-note")?.value
      });
      const msgEl = $("due-msg");
      if (!res.ok) {
        if (msgEl) { msgEl.textContent = res.message; msgEl.style.color = "var(--rd)"; }
        return;
      }
      if (msgEl) {
        msgEl.textContent = `বাকি যুক্ত হয়েছে: ${res.entry.partyName} (${formatMoney(res.entry.balance)})`;
        msgEl.style.color = "var(--gr)";
      }
      renderAllPanels();
      window.dispatchEvent(new CustomEvent("townstore:accounts-updated"));
    });

    $("due-panel")?.querySelectorAll("[data-settle-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-settle-id");
        const bal = toNumber(btn.getAttribute("data-bal"), 2);
        const inputAmt = prompt(`পরিশোধের পরিমাণ লিখুন (সর্বোচ্চ ${bal} ৳):`, String(bal));
        if (inputAmt === null) return;
        const res = settleDue(id, inputAmt);
        const msgEl = $("due-msg");
        if (!res.ok) {
          if (msgEl) { msgEl.textContent = res.message; msgEl.style.color = "var(--rd)"; }
          return;
        }
        if (msgEl) {
          msgEl.textContent = `পরিশোধ আপডেট হয়েছে। অবশিষ্ট বকেয়া: ${formatMoney(res.item.balance)}`;
          msgEl.style.color = "var(--gr)";
        }
        renderAllPanels();
        window.dispatchEvent(new CustomEvent("townstore:accounts-updated"));
      });
    });
  }

  // Expose API for Phase 4 (KPI, P&L & A4/Custom Print)
  window.TownStoreAccounts = {
    keys: KEYS,
    getState: () => ({
      products,
      customers,
      purchases,
      expenses,
      dues,
      bulkStockMap
    }),
    reload: () => {
      loadAllState();
      renderAllPanels();
    },
    toBaseUnits,
    calcBulkToPacket,
    applyBulkConversion,
    addPurchase,
    addExpense,
    addDue,
    settleDue,
    formatMoney,
    formatQty
  };

  document.addEventListener("DOMContentLoaded", () => {
    loadAllState();
    renderAllPanels();
  });
})();
