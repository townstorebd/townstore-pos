/**
 * TownStore Accounts Module — Clean Ledger, Split Payment, Reports & Inventory Edition
 */
(function () {
  "use strict";

  const KEYS = {
    productsApp: "townstore_pos_products_v1",
    productsLegacy: "ts_products_v1",
    productsMain: "townstore_products_v1",
    stockMovement: "ts_stock_movement_v1",
    customers: "ts_customers_v1",
    sales: "ts_sales_v1",
    purchases: "ts_purchases_v1",
    expenses: "ts_expenses_v1",
    dues: "ts_dues_v1",
    bulkStock: "ts_bulk_stock_v1"
  };

  const EXPENSE_CATEGORIES = [
  "দোকান ভাড়া (Outlet Rent)",
  "ওয়্যারহাউজ ভাড়া (Warehouse Rent)",
  "বিদ্যুৎ ও ইন্টারনেট বিল (Utility Bills)",
  "কর্মচারী বেতন (Salary)",
  "পরিবহন ও ডেলিভারি (Carrying Cost)",
  "কুরিয়ার চার্জ (Courier Charge)",
  "আপ্যায়ন খরচ (Entertainment)",
  "লেবার বিল (Labour Bill)",
  "রক্ষণাবেক্ষণ (Maintenance)",
  "মেরামত ও সংস্কার (Repairing and Refurbish)",
  "চিকিৎসা খরচ (Medical Expense)",
  "অফিস খরচ (Office Expense)",
  "অফিস খাবার / মিল (Office Meal)",
  "প্যাকেজিং ও ব্যাগ",
  "বিবিধ খরচ (Miscellaneous Expenditure)",
  "অন্যান্য খরচ"
];


  const PAYMENT_METHODS = [
    "হোম ডেলিভারি (পরে জানা যাবে / পেন্ডিং)",
    "ক্যাশ",
    "বিকাশ",
    "নগদ অ্যাপ",
    "কার্ড",
    "ব্যাংক"
  ];

  const SETTLE_METHODS = ["ক্যাশ", "বিকাশ", "নগদ অ্যাপ", "কার্ড", "ব্যাংক"];

  const LOW_STOCK_THRESHOLD = 5;

  const $ = (id) => document.getElementById(id);

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function toNumber(val, decimals) {
    const dec = typeof decimals === "number" ? decimals : 3;
    const factor = Math.pow(10, dec);
    if (typeof val === "number") {
      if (!Number.isFinite(val)) return 0;
      return Math.round(val * factor) / factor;
    }
    const bnDigits = "০১২৩৪৫৬৭৮৯";
    const normalized = String(val || "")
      .trim()
      .replace(/[০-৯]/g, (ch) => String(bnDigits.indexOf(ch)))
      .replace(/,/g, "")
      .replace(/[^\d.-]/g, "");
    const num = parseFloat(normalized);
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * factor) / factor;
  }

  function cleanPhone(raw) {
    const bnDigits = "০১২৩৪৫৬৭৮৯";
    return String(raw || "")
      .replace(/[০-৯]/g, (ch) => String(bnDigits.indexOf(ch)))
      .replace(/\D/g, "");
  }

  function formatBDT(amount) {
    const n = toNumber(amount, 2);
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " BDT";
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
    return String(str || "").replace(/[&<>"]/g, (ch) => {
      if (ch === "&") return "&amp;";
      if (ch === "<") return "&lt;";
      if (ch === ">") return "&gt;";
      return "&quot;";
    });
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function monthStartISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return y + "-" + m + "-01";
  }

  function fixLegacyBangla(str) {
    let s = String(str || "").trim();
    if (!s) return "";

    s = s.replace(/\(\s*fd\s*ÏÈ\?iTI/gi, "(লাল চিড়া");
    s = s.replace(/Û\s*ïd/g, "চিড়া");
    s = s.replace(/f\?°°ld/g, "মুড়ি");
    s = s.replace(/\(\s*Ç4\]/g, "(দুধ)");
    s = s.replace(/\(DeshiJ/gi, "(Deshi)");
    s = s.replace(/\[Deshi\]/gi, "(Deshi)");
    s = s.replace(/\(RoastedJ/gi, "(Roasted)");
    s = s.replace(/f1our/gi, "flour");
    s = s.replace(/3igsaw/gi, "Jigsaw");
    s = s.replace(/5O0gm/gi, "500gm");

    return s.replace(/\s+/g, " ").trim();
  }

  function normalizePaymentLabel(rawMethod) {
    const m = String(rawMethod || "").trim();
    const low = m.toLowerCase();
    if (!m) return "ক্যাশ";
    if (low === "cash" || m.includes("ক্যাশ")) return "ক্যাশ";
    if (low === "bkash" || m.includes("বিকাশ")) return "বিকাশ";
    if (low === "nagad" || m.includes("নগদ")) return "নগদ অ্যাপ";
    if (low === "card" || m.includes("কার্ড")) return "কার্ড";
    if (low === "bank" || m.includes("ব্যাংক")) return "ব্যাংক";
    if (low === "due" || m.includes("বাকি")) return "বাকি (Due)";
    if (low === "pending_delivery" || m.includes("পেন্ডিং") || m.includes("ডেলিভারি")) {
      return "হোম ডেলিভারি / পেন্ডিং";
    }
    return m;
  }

  function normalizeSplitsArray(rawSplits) {
    if (!Array.isArray(rawSplits)) return [];
    const merged = new Map();
    rawSplits.forEach((sp) => {
      if (!sp || typeof sp !== "object") return;
      const amt = Math.round(toNumber(sp.amount ?? sp.amt ?? 0, 2));
      if (amt <= 0) return;
      const label = normalizePaymentLabel(sp.method || sp.paymentMethod || "ক্যাশ");
      merged.set(label, Math.round((merged.get(label) || 0) + amt));
    });
    return Array.from(merged.entries()).map(([method, amount]) => ({ method, amount }));
  }

  function formatSplitsSummary(splits) {
    const norm = normalizeSplitsArray(splits);
    if (!norm.length) return "";
    if (norm.length === 1) return norm[0].method;
    return norm.map((sp) => sp.method + " " + formatMoney(sp.amount)).join(" + ");
  }

  function toBaseUnits(amount, unit) {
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

  function calcBulkToPacket(opts) {
    const bulk = toBaseUnits(opts.bulkQty, opts.bulkUnit);
    const pkt = toBaseUnits(opts.packetSize, opts.packetUnit);

    if (pkt.baseQty <= 0) {
      return {
        baseUnit: bulk.baseUnit,
        totalBaseQty: bulk.baseQty,
        packetsCount: 0,
        remainderBaseQty: bulk.baseQty,
        packetBaseSize: 0
      };
    }

    const packetsCount = Math.floor(bulk.baseQty / pkt.baseQty);
    const remainderBaseQty =
      bulk.baseUnit === "pcs" || pkt.baseUnit === "pcs"
        ? toNumber(bulk.baseQty - packetsCount * pkt.baseQty, 3)
        : Math.max(0, bulk.baseQty - packetsCount * pkt.baseQty);

    return {
      baseUnit: bulk.baseUnit,
      totalBaseQty: bulk.baseQty,
      packetsCount: packetsCount,
      remainderBaseQty: remainderBaseQty,
      packetBaseSize: pkt.baseQty
    };
  }

  let products = [];
  let customers = {};
  let sales = [];
  let purchases = [];
  let expenses = [];
  let dues = [];
  let bulkStockMap = {};
  let activeRange = { mode: "today", from: todayISO(), to: todayISO() };
  let activeStatementState = null;

  function normalizeProducts(raw) {
    if (!Array.isArray(raw)) return [];
    const byKey = new Map();

    raw.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const rawName = String(item.name || item.n || "").trim();
      const sku = String(item.sku || item.b || item.barcode || "").trim();
      if (!rawName && !sku) return;

      const cleanName = fixLegacyBangla(rawName);
      const cleanSize = fixLegacyBangla(item.size || item.s || "");
      const finalName = cleanName || ("Product " + sku);
      const dedupKey = (sku || cleanName).toLowerCase();

      const candidate = {
        id: String(item.id || item.i || "p_" + (idx + 1)),
        sku: sku,
        name: finalName,
        size: cleanSize,
        brand: String(item.brand || "TownStore"),
        costPrice: toNumber(item.costPrice ?? item.cost_price ?? item.buyPrice ?? item.buy_price ?? 0, 2),
        sellPrice: toNumber(item.sellPrice ?? item.sell_price ?? item.p ?? 0, 2),
        dealerPrice: toNumber(item.dealerPrice ?? item.dealer_price ?? 0, 2),
        category: String(item.category || ""),
        subcategory: String(item.subcategory || ""),
        unitQty: item.unitQty ?? "",
        unit: String(item.unit || ""),
        stock: toNumber(item.stock ?? item.st ?? 0, 3)
      };

      if (!byKey.has(dedupKey)) {
        byKey.set(dedupKey, candidate);
      } else {
        const existing = byKey.get(dedupKey);
        if (!existing.sku && candidate.sku) {
          byKey.set(dedupKey, candidate);
        }
      }
    });

    return Array.from(byKey.values());
  }

  function isPendingDeliverySale(s) {
    if (!s || typeof s !== "object") return false;
    const status = String(s.paymentStatus || s.status || "").toLowerCase();
    const pm = String(s.paymentMethod || s.method || "").toLowerCase();
    const deliv = String(s.deliveryType || "").toLowerCase();
    const dueAmt = Math.max(0, toNumber(s.dueAmount || s.due || 0, 2));

    if (status === "pending_delivery" || status === "pending" || pm === "pending_delivery") return true;
    if (dueAmt > 0 && (deliv === "home_delivery" || pm.includes("pending") || pm.includes("ডেলিভারি"))) return true;
    return false;
  }

  function syncPendingPosDeliveries() {
    let changed = false;
    if (!Array.isArray(sales)) return false;

    sales.forEach((s) => {
      if (!isPendingDeliverySale(s)) return;
      const saleId = String(s.id || s.invoiceId || s.receiptNo || "");
      const totalAmt = Math.round(toNumber(s.dueAmount || s.due || s.total || s.amount || 0, 2));
      if (totalAmt <= 0) return;

      const alreadyTracked = dues.some((d) => saleId && (d.saleId === saleId || d.refId === saleId));
      if (alreadyTracked) return;

      const custName = String(s.customerName || s.customer || s.partyName || (s.customer && s.customer.n) || "হোম ডেলিভারি গ্রাহক").trim();
      const custPhone = cleanPhone(s.customerPhone || s.phone || s.partyPhone || (s.customer && s.customer.ph) || "");
      const noteText = String(s.deliveryNote || s.address || s.note || (saleId ? "POS বিল #" + saleId : "হোম ডেলিভারি")).trim();

      dues.unshift({
        id: "DUE-POS-" + (saleId || Date.now()),
        saleId: saleId,
        refId: saleId,
        date: String(s.date || todayISO()).slice(0, 10),
        partyType: "customer",
        partyName: custName,
        partyPhone: custPhone,
        direction: "receivable",
        deliveryType: s.deliveryType || "home_delivery",
        paymentMethod: "হোম ডেলিভারি (পরে জানা যাবে / পেন্ডিং)",
        amount: totalAmt,
        paid: 0,
        balance: totalAmt,
        status: "pending_delivery",
        note: noteText,
        payments: []
      });
      changed = true;
    });

    return changed;
  }

  function getSaleEffectiveSplits(s) {
    const totalAmt = Math.max(0, toNumber(s.total ?? s.amount ?? 0, 2));
    const hasPaidField = s.paidAmount !== undefined || s.paid !== undefined;
    const paidAmt = hasPaidField
      ? Math.min(totalAmt, Math.max(0, toNumber(s.paidAmount ?? s.paid ?? 0, 2)))
      : totalAmt;

    const existingSplits = normalizeSplitsArray(s.paymentSplits || s.splits);
    if (existingSplits.length) {
      return existingSplits;
    }
    if (paidAmt <= 0) return [];
    return [{ method: normalizePaymentLabel(s.paymentMethod || s.method || "cash"), amount: Math.round(paidAmt) }];
  }

  function updateLinkedPosSale(saleId, paidDelta, splitsOrMethod, isFullSettled) {
    if (!saleId || !Array.isArray(sales)) return;
    const s = sales.find((item) => String(item.id || item.invoiceId || item.receiptNo || "") === String(saleId));
    if (!s) return;

    const incomingSplits = Array.isArray(splitsOrMethod)
      ? normalizeSplitsArray(splitsOrMethod)
      : normalizeSplitsArray([{ method: splitsOrMethod || "ক্যাশ", amount: paidDelta }]);

    const currentSplits = getSaleEffectiveSplits(s);
    const mergedMap = new Map();
    currentSplits.forEach((sp) => mergedMap.set(sp.method, sp.amount));
    incomingSplits.forEach((sp) => {
      mergedMap.set(sp.method, Math.round((mergedMap.get(sp.method) || 0) + sp.amount));
    });

    const nextSplits = Array.from(mergedMap.entries()).map(([method, amount]) => ({ method, amount }));
    s.paymentSplits = nextSplits;
    s.paymentMethod = nextSplits.length > 1
      ? formatSplitsSummary(nextSplits)
      : (nextSplits[0] ? nextSplits[0].method : String(splitsOrMethod || "ক্যাশ"));

    const prevPaid = Math.max(0, toNumber(s.paidAmount ?? s.paid ?? 0, 2));
    const totalAmt = Math.max(0, toNumber(s.total ?? s.amount ?? 0, 2));
    const actualDelta = incomingSplits.length
      ? incomingSplits.reduce((sum, sp) => sum + sp.amount, 0)
      : paidDelta;
    const nextPaid = Math.min(totalAmt || (prevPaid + actualDelta), Math.round(prevPaid + actualDelta));

    s.paidAmount = nextPaid;
    s.paid = nextPaid;
    s.dueAmount = Math.max(0, Math.round((totalAmt || nextPaid) - nextPaid));
    s.due = s.dueAmount;
    s.paymentStatus = isFullSettled || s.dueAmount <= 0 ? "paid" : "partial";
    s.settledAt = todayISO();
  }

  function loadAllState() {
    const appProds = readJSON(KEYS.productsApp, null);
    const legProds = readJSON(KEYS.productsLegacy, null);
    const sourceProds = Array.isArray(appProds) && appProds.length ? appProds : (Array.isArray(legProds) ? legProds : []);
    products = normalizeProducts(sourceProds);

    customers = readJSON(KEYS.customers, {});
    if (!customers || typeof customers !== "object") customers = {};

    sales = readJSON(KEYS.sales, []);
    if (!Array.isArray(sales)) sales = [];

    purchases = readJSON(KEYS.purchases, []);
    if (!Array.isArray(purchases)) purchases = [];

    expenses = readJSON(KEYS.expenses, []);
    if (!Array.isArray(expenses)) expenses = [];

    dues = readJSON(KEYS.dues, []);
    if (!Array.isArray(dues)) dues = [];

    bulkStockMap = readJSON(KEYS.bulkStock, {});
    if (!bulkStockMap || typeof bulkStockMap !== "object") bulkStockMap = {};

    const synced = syncPendingPosDeliveries();
    if (products.length) {
      saveProducts();
    }
    if (synced) {
      writeJSON(KEYS.dues, dues);
    }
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
      dealerPrice: p.dealerPrice,
      category: p.category,
      subcategory: p.subcategory,
      unitQty: p.unitQty,
      unit: p.unit,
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

    // POS পেজ স্টক পড়ে মূল তালিকা থেকে, তাই সেখানেও স্টক ও ক্রয়মূল্য আপডেট করা হয়
    const main = readJSON(KEYS.productsMain, null);
    if (Array.isArray(main) && main.length) {
      const byKey = new Map(products.map((p) => [productKey(p), p]));
      main.forEach((item) => {
        const p = byKey.get(productKey(item));
        if (!p) return;
        item.stock = p.stock;
        if (p.costPrice > 0) item.costPrice = p.costPrice;
      });
      writeJSON(KEYS.productsMain, main);
    }
  }

  function productKey(item) {
    return String(item.sku || item.b || item.barcode || item.id || item.i || "").trim().toLowerCase();
  }

  /* ---------- স্টক অ্যাডজাস্টমেন্ট ও রিটার্ন ---------- */

  const ADJUST_TYPES = {
    return: { label: "গ্রাহক রিটার্ন", sign: 1 },
    wrong_sale: { label: "ভুল সেল সংশোধন", sign: 1 },
    add: { label: "স্টক বাড়ানো (গণনা সংশোধন)", sign: 1 },
    damage: { label: "নষ্ট / মেয়াদোত্তীর্ণ", sign: -1 },
    remove: { label: "স্টক কমানো (গণনা সংশোধন)", sign: -1 }
  };

  function findStockProduct(code) {
    const q = String(code || "").trim().toLowerCase();
    if (!q) return null;
    const main = readJSON(KEYS.productsMain, null);
    const list = Array.isArray(main) && main.length ? main : products;
    return list.find((p) => String(p.sku || "").trim().toLowerCase() === q) ||
      list.find((p) => String(p.barcode || "").trim().toLowerCase() === q) || null;
  }

  function readStockLog() {
    const log = readJSON(KEYS.stockMovement, []);
    return Array.isArray(log) ? log : [];
  }

  function adjustStock(opts) {
    const type = ADJUST_TYPES[opts.type];
    const qty = toNumber(opts.qty, 3);
    const found = findStockProduct(opts.sku);
    if (!found) return { ok: false, message: "এই SKU-র কোনো পণ্য পাওয়া যায়নি।" };
    if (!type) return { ok: false, message: "অ্যাডজাস্টমেন্টের ধরন নির্বাচন করুন।" };
    if (!(qty > 0)) return { ok: false, message: "সঠিক পরিমাণ লিখুন (0-এর বেশি)।" };

    const before = toNumber(found.stock, 3);
    const after = toNumber(before + type.sign * qty, 3);
    if (after < 0) return { ok: false, message: "স্টকে আছে মাত্র " + formatQty(before) + "। এর বেশি কমানো যাবে না।" };

    // তিনটি তালিকাতেই শুধু এই পণ্যের স্টক বদলানো হয়, অন্য কোনো তথ্য নয়
    const key = productKey(found);
    [KEYS.productsMain, KEYS.productsApp, KEYS.productsLegacy].forEach((storeKey) => {
      const list = readJSON(storeKey, null);
      if (!Array.isArray(list)) return;
      list.forEach((item) => {
        if (productKey(item) !== key) return;
        if (storeKey === KEYS.productsLegacy) item.st = after;
        else item.stock = after;
      });
      writeJSON(storeKey, list);
    });

    const session = window.TownStoreAuth && window.TownStoreAuth.getSession();
    const entry = {
      id: "ADJ-" + Date.now(),
      date: todayISO(),
      at: new Date().toISOString(),
      sku: String(found.sku || ""),
      productName: String(found.name || ""),
      type: opts.type,
      qty: qty,
      delta: type.sign * qty,
      stockBefore: before,
      stockAfter: after,
      billNo: String(opts.billNo || "").trim(),
      note: String(opts.note || "").trim(),
      by: (session && (session.name || session.userId)) || ""
    };
    const log = readStockLog();
    log.unshift(entry);
    writeJSON(KEYS.stockMovement, log.slice(0, 3000));

    loadAllState();
    return { ok: true, entry: entry };
  }

  function bindStockAdjustForm() {
    const form = $("adj-form");
    if (!form) return;
    const skuInput = $("adj-sku");
    const msg = $("adj-msg");
    const say = (text, ok) => {
      msg.textContent = text;
      msg.style.color = ok ? "#166534" : "#b91c1c";
    };
    const showProduct = () => {
      const p = findStockProduct(skuInput.value);
      $("adj-product").textContent = !skuInput.value.trim() ? "" :
        p ? p.name + " — বর্তমান স্টক: " + formatQty(p.stock) : "এই SKU-র কোনো পণ্য পাওয়া যায়নি";
      return p;
    };

    skuInput.addEventListener("input", function () { msg.textContent = ""; showProduct(); });
    // স্ক্যানার SKU-র পরে Enter পাঠায়: ফর্ম জমা না দিয়ে পরিমাণের ঘরে যায়
    skuInput.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (showProduct()) $("adj-qty").focus();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const res = adjustStock({
        sku: skuInput.value,
        type: $("adj-type").value,
        qty: $("adj-qty").value,
        billNo: $("adj-bill").value,
        note: $("adj-note").value
      });
      if (!res.ok) return say(res.message, false);
      renderAll();
      form.reset();
      $("adj-product").textContent = "";
      say(res.entry.productName + ": স্টক " + formatQty(res.entry.stockBefore) + " → " + formatQty(res.entry.stockAfter) + " (সেভ হয়েছে)", true);
      skuInput.focus();
    });
  }

  function renderStockSkuList() {
    const dl = $("adj-sku-list");
    if (!dl) return;
    dl.innerHTML = products
      .filter((p) => p.sku)
      .map((p) => '<option value="' + escapeHtml(p.sku) + '">' + escapeHtml(p.name) + "</option>")
      .join("");
  }

  function saveAccountsState() {
    saveProducts();
    writeJSON(KEYS.customers, customers);
    writeJSON(KEYS.sales, sales);
    writeJSON(KEYS.purchases, purchases);
    writeJSON(KEYS.expenses, expenses);
    writeJSON(KEYS.dues, dues);
    writeJSON(KEYS.bulkStock, bulkStockMap);

    if (window.TownStoreCloudSync && typeof window.TownStoreCloudSync.push === "function") {
      window.TownStoreCloudSync.push();
    }
  }

  function resetAllSalesAndAccountsData() {
    sales = [];
    purchases = [];
    expenses = [];
    dues = [];
    bulkStockMap = {};
    activeStatementState = null;

    Object.keys(customers).forEach((k) => {
      if (customers[k] && typeof customers[k] === "object") {
        customers[k].k = 0;
        customers[k].s = 0;
        customers[k].due = 0;
      }
    });

    writeJSON(KEYS.sales, []);
    writeJSON(KEYS.purchases, []);
    writeJSON(KEYS.expenses, []);
    writeJSON(KEYS.dues, []);
    writeJSON(KEYS.bulkStock, {});
    writeJSON(KEYS.customers, customers);

    if (window.TownStoreCloudSync && typeof window.TownStoreCloudSync.push === "function") {
      window.TownStoreCloudSync.push();
    }

    renderAll();
  }

  function getPartyKey(name, phone) {
    const p = cleanPhone(phone);
    const n = String(name || "").trim().toLowerCase();
    if (p) return "ph:" + p;
    return "nm:" + n;
  }

  function matchesCustomer(recordName, recordPhone, queryName, queryPhone) {
    const qPh = cleanPhone(queryPhone);
    const qNm = String(queryName || "").trim().toLowerCase();
    const rPh = cleanPhone(recordPhone);
    const rNm = String(recordName || "").trim().toLowerCase();

    if (qPh && rPh && (qPh === rPh || qPh.includes(rPh) || rPh.includes(qPh))) {
      return true;
    }
    if (!qPh && qNm && rNm && (qNm === rNm || qNm.includes(rNm) || rNm.includes(qNm))) {
      return true;
    }
    return false;
  }

  function findCustomerDueSummary(nameQuery, phoneQuery) {
    const cleanQPhone = cleanPhone(phoneQuery);
    const cleanQName = String(nameQuery || "").trim().toLowerCase();

    if (!cleanQPhone && !cleanQName) return null;

    const matchedDues = dues.filter((d) => {
      if (d.direction === "payable") return false;
      const bal = Math.max(0, toNumber(d.balance, 2));
      if (bal <= 0) return false;
      return matchesCustomer(d.partyName, d.partyPhone, nameQuery, phoneQuery);
    });

    const totalDue = matchedDues.reduce((sum, d) => sum + Math.max(0, toNumber(d.balance, 2)), 0);
    const displayName = nameQuery || (matchedDues[0] ? matchedDues[0].partyName : "গ্রাহক");
    const displayPhone = cleanQPhone || (matchedDues[0] ? cleanPhone(matchedDues[0].partyPhone) : "");

    return {
      name: displayName,
      phone: displayPhone,
      totalDue: Math.round(totalDue),
      items: matchedDues
    };
  }

  function getGroupedReceivableCustomers() {
    const map = new Map();

    dues.forEach((d) => {
      if (d.direction === "payable") return;
      const bal = Math.max(0, toNumber(d.balance, 2));
      if (bal <= 0) return;

      const key = getPartyKey(d.partyName, d.partyPhone);
      if (!map.has(key)) {
        map.set(key, {
          key: key,
          name: d.partyName || "গ্রাহক",
          phone: cleanPhone(d.partyPhone),
          totalDue: 0,
          dueIds: [],
          lastDate: d.date || todayISO(),
          paymentMethod: d.paymentMethod || "হোম ডেলিভারি (পরে জানা যাবে / পেন্ডিং)"
        });
      }
      const entry = map.get(key);
      entry.totalDue = Math.round(entry.totalDue + bal);
      entry.dueIds.push(d.id);
      if (d.date && d.date > entry.lastDate) entry.lastDate = d.date;
      if (d.paymentMethod) entry.paymentMethod = d.paymentMethod;
    });

    return Array.from(map.values());
  }

  function getLastPaymentDateForCustomer(nameQuery, phoneQuery) {
    let lastPayDate = "";

    dues.forEach((d) => {
      if (d.direction === "payable") return;
      if (!matchesCustomer(d.partyName, d.partyPhone, nameQuery, phoneQuery)) return;

      if (Array.isArray(d.payments)) {
        d.payments.forEach((p) => {
          const pd = String((p && p.date) || "").slice(0, 10);
          if (pd && (!lastPayDate || pd > lastPayDate)) {
            lastPayDate = pd;
          }
        });
      }

      const paidAmt = Math.max(0, toNumber(d.paid, 2));
      const settledAt = String(d.settledAt || "").slice(0, 10);
      if (paidAmt > 0 && settledAt && (!lastPayDate || settledAt > lastPayDate)) {
        lastPayDate = settledAt;
      }
    });

    sales.forEach((s) => {
      const sName = s.customerName || s.customer || s.partyName || "";
      const sPhone = s.customerPhone || s.phone || s.partyPhone || "";
      if (!matchesCustomer(sName, sPhone, nameQuery, phoneQuery)) return;

      const paidAmt = Math.max(0, toNumber(s.paidAmount || s.paid || 0, 2));
      const settledAt = String(s.settledAt || "").slice(0, 10);
      if (paidAmt > 0 && settledAt && (!lastPayDate || settledAt > lastPayDate)) {
        lastPayDate = settledAt;
      }
    });

    return lastPayDate;
  }

  function extractItemsFromSaleRecord(s) {
    if (!s || typeof s !== "object") return [];
    const candidateArrays = [
      s.items,
      s.cart,
      s.lines,
      s.lineItems,
      s.orderItems,
      s.products
    ];
    for (let i = 0; i < candidateArrays.length; i++) {
      const arr = candidateArrays[i];
      if (Array.isArray(arr) && arr.length > 0) {
        return arr;
      }
    }
    return [];
  }

  function normalizeSaleItem(it) {
    if (!it || typeof it !== "object") return null;
    const rawName =
      it.n ||
      it.name ||
      it.productName ||
      it.title ||
      it.itemName ||
      (it.product && (it.product.name || it.product.n)) ||
      "";
    const pName = fixLegacyBangla(rawName);
    const qty = Math.max(
      0.001,
      toNumber(it.q !== undefined ? it.q : (it.qty !== undefined ? it.qty : (it.quantity || 1)), 3)
    );
    const unitRaw = it.unit || it.u || it.uom || "";
    const unit = unitRaw ? String(unitRaw).trim() : "";
    const unitPrice = toNumber(
      it.p !== undefined ? it.p : (it.price !== undefined ? it.price : (it.sellPrice || it.rate || 0)),
      2
    );
    const lineAmt = Math.max(
      0,
      toNumber(
        it.lineTotal !== undefined
          ? it.lineTotal
          : (it.total !== undefined ? it.total : (it.amount !== undefined ? it.amount : unitPrice * qty)),
        2
      )
    );

    if (!pName && lineAmt <= 0) return null;
    return {
      id: String(it.id || it.productId || ""),
      sku: String(it.sku || it.b || it.barcode || "").trim(),
      name: pName || "পণ্য",
      qty: qty,
      unit: unit,
      amount: lineAmt
    };
  }

  function formatItemsBrief(normList, fallbackText) {
    if (!Array.isArray(normList) || !normList.length) {
      return fallbackText || "আইটেম বিস্তারিত সেভ হয়নি";
    }
    return normList
      .map((it) => {
        const unitText = it.unit ? " " + it.unit : "";
        return it.name + " × " + formatQty(it.qty) + unitText + " (" + formatMoney(it.amount) + ")";
      })
      .join(", ");
  }

  function buildCustomerStatementData(opts) {
    const custName = String(opts.name || "").trim() || "গ্রাহক";
    const custPhone = cleanPhone(opts.phone || "");
    const preset = opts.preset || "month";
    const today = todayISO();
    const lastPayDate = getLastPaymentDateForCustomer(custName, custPhone);

    let fromDate = monthStartISO();
    let toDate = opts.to || today;
    let rangeLabel = "চলতি মাস (" + fromDate + " থেকে " + toDate + ")";

    if (preset === "since_last_payment") {
      fromDate = lastPayDate || monthStartISO();
      toDate = today;
      rangeLabel = lastPayDate
        ? "শেষ পেমেন্টের পর (" + fromDate + " থেকে " + toDate + ")"
        : "শেষ পেমেন্টের রেকর্ড নেই — চলতি মাস (" + fromDate + " থেকে " + toDate + ")";
    } else if (preset === "custom") {
      fromDate = opts.from || monthStartISO();
      toDate = opts.to || today;
      if (fromDate > toDate) {
        const tmp = fromDate;
        fromDate = toDate;
        toDate = tmp;
      }
      rangeLabel = "নির্বাচিত মেয়াদ (" + fromDate + " থেকে " + toDate + ")";
    }

    const matchedSales = sales
      .filter((s) => {
        const ds = String(s.date || s.createdAt || "").slice(0, 10);
        if (!ds || ds < fromDate || ds > toDate) return false;
        const sName = s.customerName || s.customer || s.partyName || (s.customer && s.customer.n) || "";
        const sPhone = s.customerPhone || s.phone || s.partyPhone || (s.customer && s.customer.ph) || "";
        return matchesCustomer(sName, sPhone, custName, custPhone);
      })
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

    const matchedDues = dues
      .filter((d) => {
        if (d.direction === "payable") return false;
        return matchesCustomer(d.partyName, d.partyPhone, custName, custPhone);
      })
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

    const productSummaryMap = new Map();
    const billMap = new Map();
    const ledgerRows = [];
    const seenSaleIds = new Set();

    function addToProductSummary(normItem) {
      if (!normItem || !normItem.name) return;
      const key = normItem.name.toLowerCase() + "|" + normItem.unit.toLowerCase();
      if (!productSummaryMap.has(key)) {
        productSummaryMap.set(key, {
          name: normItem.name,
          unit: normItem.unit,
          qty: 0,
          amount: 0
        });
      }
      const agg = productSummaryMap.get(key);
      agg.qty = toNumber(agg.qty + normItem.qty, 3);
      agg.amount = Math.round(agg.amount + normItem.amount);
    }

    matchedSales.forEach((s, idx) => {
      const billNo = String(s.id || s.invoiceId || s.receiptNo || "BILL-" + (idx + 1));
      seenSaleIds.add(billNo);

      const dateStr = String(s.date || s.createdAt || "").slice(0, 10);
      const billTotal = Math.max(0, toNumber(s.total || s.amount || 0, 2));
      const billPaid = Math.max(0, toNumber(s.paidAmount || s.paid || 0, 2));
      const billDue = Math.max(0, toNumber(s.dueAmount || s.due || 0, 2));
      const rawItems = extractItemsFromSaleRecord(s);
      const normItems = rawItems.map(normalizeSaleItem).filter(Boolean);

      if (!billMap.has(billNo)) {
        billMap.set(billNo, {
          billNo: billNo,
          date: dateStr,
          billAmt: billTotal,
          paidAmt: billPaid,
          dueAmt: billDue,
          items: normItems.slice(),
          fallbackNote: s.note || s.deliveryNote || ""
        });
      } else {
        const existing = billMap.get(billNo);
        if (billTotal > existing.billAmt) existing.billAmt = billTotal;
        existing.paidAmt = Math.max(existing.paidAmt, billPaid);
        existing.dueAmt = Math.max(0, existing.billAmt - existing.paidAmt);
        normItems.forEach((it) => existing.items.push(it));
      }
    });

    billMap.forEach((b) => {
      b.items.forEach(addToProductSummary);
      const linkedDue = matchedDues.find((d) => String(d.saleId || d.refId || "") === b.billNo);
      const postSalePayments = linkedDue && Array.isArray(linkedDue.payments)
        ? linkedDue.payments.reduce((s, p) => s + Math.max(0, toNumber(p && p.amount, 2)), 0)
        : 0;

      const initialPaid = linkedDue
        ? Math.max(0, Math.round(toNumber(linkedDue.paid, 2) - postSalePayments))
        : b.paidAmt;
      const effectiveDue = linkedDue
        ? Math.max(0, toNumber(linkedDue.balance, 2))
        : (b.dueAmt > 0 ? b.dueAmt : Math.max(0, b.billAmt - initialPaid));

      ledgerRows.push({
        date: b.date,
        type: "বিক্রয় বিল #" + b.billNo,
        details: formatItemsBrief(b.items, b.fallbackNote),
        billAmt: b.billAmt,
        paidAmt: initialPaid,
        dueAmt: effectiveDue
      });
    });

    matchedDues.forEach((d) => {
      const dDate = String(d.date || "").slice(0, 10);
      const linkedId = String(d.saleId || d.refId || "");
      const alreadyInBills = linkedId && seenSaleIds.has(linkedId);
      const postSalePayments = Array.isArray(d.payments)
        ? d.payments.reduce((s, p) => s + Math.max(0, toNumber(p && p.amount, 2)), 0)
        : 0;

      if (!alreadyInBills && dDate >= fromDate && dDate <= toDate) {
        const amt = Math.max(0, toNumber(d.amount, 2));
        const bal = Math.max(0, toNumber(d.balance, 2));
        const initialPaidOnDue = Math.max(0, Math.round(toNumber(d.paid, 2) - postSalePayments));

        let dueItems = extractItemsFromSaleRecord(d).map(normalizeSaleItem).filter(Boolean);
        if (!dueItems.length && linkedId && Array.isArray(sales)) {
          const refSale = sales.find((s) => String(s.id || s.invoiceId || s.receiptNo || "") === linkedId);
          if (refSale) {
            dueItems = extractItemsFromSaleRecord(refSale).map(normalizeSaleItem).filter(Boolean);
          }
        }
        dueItems.forEach(addToProductSummary);

        ledgerRows.push({
          date: dDate,
          type: d.paymentMethod || "বাকি এন্ট্রি",
          details: formatItemsBrief(dueItems, d.note || "বাকি হিসাব এন্ট্রি"),
          billAmt: amt,
          paidAmt: initialPaidOnDue,
          dueAmt: bal
        });
      }

      if (Array.isArray(d.payments)) {
        d.payments.forEach((pay) => {
          const pDate = String((pay && pay.date) || "").slice(0, 10);
          if (pDate && pDate >= fromDate && pDate <= toDate) {
            const pAmt = Math.max(0, toNumber(pay.amount, 2));
            const splitText = Array.isArray(pay.splits) && pay.splits.length > 1
              ? formatSplitsSummary(pay.splits)
              : (pay.method || "ক্যাশ");
            ledgerRows.push({
              date: pDate,
              type: "পেমেন্ট (" + splitText + ")",
              details: (linkedId ? "বিল #" + linkedId + " " : "") + "বকেয়া পরিশোধ",
              billAmt: 0,
              paidAmt: pAmt,
              dueAmt: 0
            });
          }
        });
      }
    });

    ledgerRows.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

    const totalBilledInPeriod = Math.round(ledgerRows.reduce((s, r) => s + r.billAmt, 0));
    const totalPaidInPeriod = Math.round(ledgerRows.reduce((s, r) => s + r.paidAmt, 0));
    const periodNetBalance = Math.max(0, totalBilledInPeriod - totalPaidInPeriod);
    const currentTotalDue = Math.round(matchedDues.reduce((sum, d) => sum + Math.max(0, toNumber(d.balance, 2)), 0));
    const productSummaryList = Array.from(productSummaryMap.values()).sort((a, b) => b.amount - a.amount);

    return {
      name: custName,
      phone: custPhone,
      preset: preset,
      fromDate: fromDate,
      toDate: toDate,
      lastPayDate: lastPayDate,
      rangeLabel: rangeLabel,
      productSummary: productSummaryList,
      ledgerRows: ledgerRows,
      totalBilledInPeriod: totalBilledInPeriod,
      totalPaidInPeriod: totalPaidInPeriod,
      periodNetBalance: periodNetBalance,
      currentTotalDue: currentTotalDue
    };
  }

  function renderCustomerStatementPanel(st) {
    const box = $("customer-statement-panel");
    if (!box || !st) return;

    const prodRowsHtml = st.productSummary.length
      ? st.productSummary.map((p, idx) =>
          "<tr>" +
            "<td>" + (idx + 1) + "</td>" +
            "<td><b>" + escapeHtml(p.name) + "</b></td>" +
            '<td style="text-align:right">' + formatQty(p.qty) + (p.unit ? " " + escapeHtml(p.unit) : "") + "</td>" +
            '<td style="text-align:right"><b>' + formatMoney(p.amount) + "</b></td>" +
          "</tr>"
        ).join("")
      : '<tr><td colspan="4" class="empty-cell">নির্বাচিত সময়ে পণ্যের বিস্তারিত লিস্ট নেই</td></tr>';

    const ledgerHtml = st.ledgerRows.length
      ? st.ledgerRows.map((r) =>
          "<tr>" +
            "<td>" + escapeHtml(r.date) + "</td>" +
            "<td><b>" + escapeHtml(r.type) + "</b></td>" +
            "<td>" + escapeHtml(r.details) + "</td>" +
            '<td style="text-align:right">' + (r.billAmt > 0 ? formatMoney(r.billAmt) : "-") + "</td>" +
            '<td style="text-align:right" class="pos-val">' + (r.paidAmt > 0 ? formatMoney(r.paidAmt) : "-") + "</td>" +
            '<td style="text-align:right" class="neg-val">' + (r.dueAmt > 0 ? formatMoney(r.dueAmt) : "-") + "</td>" +
          "</tr>"
        ).join("")
      : '<tr><td colspan="6" class="empty-cell">নির্বাচিত সময়ে কোনো লেনদেন পাওয়া যায়নি</td></tr>';

    box.style.display = "block";
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">' +
        '<div>' +
          '<strong>কাস্টমার A4 স্টেটমেন্ট: ' + escapeHtml(st.name) + (st.phone ? " (" + escapeHtml(st.phone) + ")" : "") + '</strong>' +
          '<div class="muted-sub">' + escapeHtml(st.rangeLabel) + (st.lastPayDate ? " • সর্বশেষ পেমেন্ট: " + escapeHtml(st.lastPayDate) : "") + "</div>" +
        "</div>" +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button type="button" class="btn-sm ' + (st.preset === "month" ? "" : "outline") + '" id="st-preset-month">পুরো মাস</button>' +
          '<button type="button" class="btn-sm ' + (st.preset === "since_last_payment" ? "" : "outline") + '" id="st-preset-lastpay">শেষ পেমেন্টের পর থেকে</button>' +
          '<button type="button" class="btn-sm" id="st-print-a4-btn">A4 প্রিন্ট করুন</button>' +
          '<button type="button" class="btn-sm outline" id="st-close-btn">বন্ধ</button>' +
        "</div>" +
      "</div>" +
      '<div class="acc-form-grid" style="margin-bottom:10px;">' +
        '<div class="acc-field"><label for="st-from-date">শুরুর তারিখ</label><input id="st-from-date" type="date" value="' + escapeHtml(st.fromDate) + '" /></div>' +
        '<div class="acc-field"><label for="st-to-date">শেষের তারিখ</label><input id="st-to-date" type="date" value="' + escapeHtml(st.toDate) + '" /></div>' +
        '<div class="acc-field acc-span-2" style="display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;">' +
          '<button type="button" class="btn-sm outline" id="st-apply-custom">তারিখ অনুযায়ী দেখুন</button>' +
          '<span class="muted-sub">মেয়াদে মোট বিল: <b>' + formatMoney(st.totalBilledInPeriod) + '</b> • মোট জমা: <b class="pos-val">' + formatMoney(st.totalPaidInPeriod) + '</b> • মেয়াদের বাকি (বিল − জমা): <b class="neg-val">' + formatMoney(st.periodNetBalance) + '</b> • সর্বমোট বর্তমান বাকি: <b class="neg-val">' + formatMoney(st.currentTotalDue) + "</b></span>" +
        "</div>" +
      "</div>" +
      '<h4 class="acc-subhead">মাসিক / মেয়াদভিত্তিক পণ্য ব্যবহারের সারসংক্ষেপ (কোন পণ্য কতটুকু নিয়েছেন)</h4>' +
      '<div class="acc-table-wrap" style="margin-bottom:10px;"><table class="acc-table"><thead><tr><th>#</th><th>পণ্য</th><th style="text-align:right">মোট পরিমাণ</th><th style="text-align:right">মোট টাকা</th></tr></thead><tbody>' + prodRowsHtml + "</tbody></table></div>" +
      '<h4 class="acc-subhead">তারিখ অনুযায়ী কেনাকাটা ও পেমেন্ট লগ</h4>' +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>তারিখ</th><th>ধরন</th><th>পণ্যের বিবরণ / নোট</th><th style="text-align:right">বিল</th><th style="text-align:right">জমা</th><th style="text-align:right">বাকি</th></tr></thead><tbody>' + ledgerHtml + "</tbody></table></div>";

    if ($("st-preset-month")) {
      $("st-preset-month").addEventListener("click", function () {
        activeStatementState = buildCustomerStatementData({ name: st.name, phone: st.phone, preset: "month" });
        renderCustomerStatementPanel(activeStatementState);
      });
    }
    if ($("st-preset-lastpay")) {
      $("st-preset-lastpay").addEventListener("click", function () {
        activeStatementState = buildCustomerStatementData({ name: st.name, phone: st.phone, preset: "since_last_payment" });
        renderCustomerStatementPanel(activeStatementState);
      });
    }
    if ($("st-apply-custom")) {
      $("st-apply-custom").addEventListener("click", function () {
        activeStatementState = buildCustomerStatementData({
          name: st.name,
          phone: st.phone,
          preset: "custom",
          from: $("st-from-date") ? $("st-from-date").value : st.fromDate,
          to: $("st-to-date") ? $("st-to-date").value : st.toDate
        });
        renderCustomerStatementPanel(activeStatementState);
      });
    }
    if ($("st-print-a4-btn")) {
      $("st-print-a4-btn").addEventListener("click", function () {
        printCustomerStatementA4(activeStatementState || st);
      });
    }
    if ($("st-close-btn")) {
      $("st-close-btn").addEventListener("click", function () {
        activeStatementState = null;
        box.style.display = "none";
        box.innerHTML = "";
      });
    }
  }

  function printCustomerStatementA4(st) {
    if (!st) return;
    const dmy = (d) => d ? String(d).split("-").reverse().join("/") : "—";
    const n = (v) => v > 0 ? formatMoney(v) : "—";

    const prodRows = st.productSummary.length
      ? st.productSummary.map((p, idx) =>
          "<tr>" +
            '<td class="c">' + (idx + 1) + "</td>" +
            "<td>" + escapeHtml(p.name) + "</td>" +
            '<td class="c">' + formatQty(p.qty) + (p.unit ? " " + escapeHtml(p.unit) : "") + "</td>" +
            '<td class="n">' + formatMoney(p.amount) + "</td>" +
          "</tr>"
        ).join("")
      : '<tr><td colspan="4" style="text-align:center">No detailed items in selected period</td></tr>';

    const txRows = st.ledgerRows.length
      ? st.ledgerRows.map((r) =>
          "<tr>" +
            "<td>" + escapeHtml(dmy(r.date)) + "</td>" +
            "<td>" + escapeHtml(r.type) + "</td>" +
            "<td>" + escapeHtml(r.details) + "</td>" +
            '<td class="n">' + n(r.billAmt) + "</td>" +
            '<td class="n">' + n(r.paidAmt) + "</td>" +
            '<td class="n">' + n(r.dueAmt) + "</td>" +
          "</tr>"
        ).join("")
      : '<tr><td colspan="6" style="text-align:center">No transactions in selected period</td></tr>';

    if ($("print-body")) {
      const info = (label, val) => "<div><b>" + label + "</b><span>" + escapeHtml(val) + "</span></div>";
      const sum = (label, val, cls) => '<tr class="' + (cls || "") + '"><td colspan="3" class="n">' + label + '</td><td class="n">' + formatMoney(val) + "</td></tr>";
      $("print-body").innerHTML =
        printStyle() +
        '<div class="st">' +
          '<div class="st-head"><h1>কাস্টমার স্টেটমেন্ট<small>Purchase &amp; Due Statement</small></h1><img src="images/townstore-logo.png" alt="TownStore"></div>' +
          '<div class="st-shop">H-11, R-12, Merul Badda, DIT project, Dhaka &nbsp;•&nbsp; 01720003870</div>' +
          '<div class="st-meta">' +
            info("কাস্টমারের নাম", st.name) + info("ফোন", st.phone || "—") +
            info("হিসাবের সময়", dmy(st.fromDate) + " – " + dmy(st.toDate)) + info("শেষ পেমেন্ট", dmy(st.lastPayDate)) +
            info("স্টেটমেন্টের তারিখ", new Date().toLocaleDateString("en-GB")) +
          "</div>" +
          "<h3>কোন পণ্য কতটুকু নেওয়া হয়েছে</h3>" +
          '<table><thead><tr><th style="width:8%">ক্রমিক</th><th>প্রোডাক্টের নাম</th><th style="width:16%">মোট পরিমাণ</th><th style="width:18%">মোট দাম</th></tr></thead><tbody>' + prodRows + "</tbody></table>" +
          "<h3>তারিখ অনুযায়ী কেনাকাটা ও পেমেন্ট</h3>" +
          '<table><thead><tr><th style="width:12%">তারিখ</th><th style="width:17%">ধরন</th><th>বিবরণ</th><th style="width:11%">বিল</th><th style="width:11%">পরিশোধ</th><th style="width:11%">বাকি</th></tr></thead><tbody>' + txRows + "</tbody></table>" +
          "<h3>সারসংক্ষেপ</h3>" +
          "<table><tbody>" +
            sum("এই সময়ের মোট বিল", st.totalBilledInPeriod) +
            sum("এই সময়ে পরিশোধ", st.totalPaidInPeriod) +
            sum("এই সময়ের বাকি (বিল − পরিশোধ)", st.periodNetBalance, "total") +
            sum("বর্তমান মোট বাকি", st.currentTotalDue, "due") +
          "</tbody></table>" +
        "</div>";
    }

    if ($("print-sheet")) $("print-sheet").setAttribute("aria-hidden", "false");
    const logo = $("print-body") && $("print-body").querySelector("img");
    if (logo && !logo.complete) logo.onload = logo.onerror = () => window.print();
    else window.print();
  }

  function getRangeBounds(mode, customFrom, customTo) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const today = y + "-" + m + "-" + d;

    if (mode === "monthly") {
      return { from: y + "-" + m + "-01", to: today };
    }
    if (mode === "yearly") {
      return { from: y + "-01-01", to: today };
    }
    if (mode === "custom") {
      const f = customFrom || today;
      const t = customTo || f;
      return f <= t ? { from: f, to: t } : { from: t, to: f };
    }
    return { from: today, to: today };
  }

  function inRange(dateStr, bounds) {
    const ds = String(dateStr || "").slice(0, 10);
    if (!ds) return false;
    return ds >= bounds.from && ds <= bounds.to;
  }

  // ===== বিকাশ ও কার্ডের চার্জ: বিক্রি থেকে নিজে হিসাব হয়, আলাদা করে সেভ হয় না =====
  const CHARGE_RATES = { "বিকাশ": 1.15, "কার্ড": 1.3 }; // শতকরা হার বদলালে এখানে বদলান
  const CHARGE_NAMES = { "বিকাশ": "বিকাশ চার্জ", "কার্ড": "কার্ড চার্জ" };

  function money2(v) {
    return "৳ " + Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // দিন ও মাধ্যম অনুযায়ী: কত টাকা নেওয়া হলো, চার্জ কত, ব্যাংকে আসবে কত
  function getChargeRows() {
    const rows = new Map();
    const paidLater = new Map(); // বিল নং + মাধ্যম -> পরে আদায় হওয়া টাকা

    function add(date, method, amount) {
      const rate = CHARGE_RATES[method];
      const day = String(date || "").slice(0, 10);
      if (!rate || !day || amount <= 0) return;
      const key = day + "|" + method;
      const row = rows.get(key) || { date: day, method: method, gross: 0, charge: 0 };
      row.gross += amount;
      row.charge = Math.round(row.charge * 100 + Math.round(amount * rate)) / 100;
      rows.set(key, row);
    }

    // বাকি আদায়: যেদিন টাকা এসেছে সেদিনের হিসাবে
    dues.forEach((d) => {
      if (d.direction === "payable" || !Array.isArray(d.payments)) return;
      d.payments.forEach((p) => {
        const splits = normalizeSplitsArray(p.splits && p.splits.length ? p.splits : [{ method: p.method, amount: p.amount }]);
        splits.forEach((sp) => {
          add(p.date, sp.method, sp.amount);
          if (d.saleId) {
            const key = d.saleId + "|" + sp.method;
            paidLater.set(key, (paidLater.get(key) || 0) + sp.amount);
          }
        });
      });
    });

    // বিক্রির সময় নেওয়া টাকা (পরের আদায় বাদ দিয়ে, যাতে দুইবার না ধরে)
    sales.forEach((sale) => {
      const id = String(sale.id || sale.invoiceId || sale.receiptNo || "");
      const total = toNumber(sale.total ?? sale.amount ?? 0, 2);
      getSaleEffectiveSplits(sale).forEach((sp) => {
        const later = paidLater.get(id + "|" + sp.method) || 0;
        add(sale.date, sp.method, Math.min(sp.amount, total || sp.amount) - later);
      });
    });

    return Array.from(rows.values()).sort((a, b) => b.date.localeCompare(a.date));
  }

  // চার্জগুলোকে খরচের তালিকার মতো করে সাজানো
  function getChargeExpenses() {
    return getChargeRows().map((r) => ({
      date: r.date,
      category: CHARGE_NAMES[r.method],
      amount: r.charge,
      paymentMethod: r.method,
      note: "অটো • আদায় " + money2(r.gross) + " • ব্যাংকে আসবে " + money2(r.gross - r.charge)
    }));
  }

  function getAllExpenses() {
    return expenses.concat(getChargeExpenses()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function computeSummary(bounds) {
    const fPurchases = purchases.filter((x) => inRange(x.date, bounds));
    const fExpenses = getAllExpenses().filter((x) => inRange(x.date, bounds));
    const fSales = sales.filter((x) => inRange(x.date, bounds));

    const totalPurchase = fPurchases.reduce((sum, x) => sum + toNumber(x.totalCost, 2), 0);
    const totalExpense = fExpenses.reduce((sum, x) => sum + toNumber(x.amount, 2), 0);
    const totalSales = fSales.reduce((sum, x) => sum + toNumber(x.total || x.amount, 2), 0);

    let cogs = 0;
    fSales.forEach((s) => {
      if (typeof s.cogs === "number") {
        cogs += toNumber(s.cogs, 2);
      } else {
        const items = extractItemsFromSaleRecord(s);
        items.forEach((it) => {
          const prod = products.find((p) => p.id === String(it.id) || p.name === fixLegacyBangla(it.n || it.name || ""));
          const unitCost = toNumber(it.costPrice || it.buyPrice || (prod ? prod.costPrice : 0), 2);
          cogs += unitCost * toNumber(it.q ?? it.qty ?? 1, 3);
        });
      }
    });

    const grossProfit = totalSales - cogs;
    const netProfitLoss = grossProfit - totalExpense;
    return {
      totalPurchase: totalPurchase,
      totalSales: totalSales,
      cogs: cogs,
      grossProfit: grossProfit,
      totalExpense: totalExpense,
      netProfitLoss: netProfitLoss,
      filteredPurchases: fPurchases,
      filteredExpenses: fExpenses,
      filteredSales: fSales
    };
  }

  function computeDetailedSalesReport(bounds) {
    const fSales = sales.filter((s) => inRange(s.date || s.createdAt || "", bounds));
    const fExpenses = getAllExpenses().filter((e) => inRange(e.date || "", bounds));

    let totalSales = 0;
    let totalPaid = 0;
    let totalDue = 0;
    let totalDiscount = 0;
    let totalDelivery = 0;
    let cogs = 0;

    const paymentMap = new Map();
    const salesmanMap = new Map();
    const productMap = new Map();

    function addPaymentMethodBucket(methodLabel, collectedDelta, dueDelta, billedDelta, incrementBill) {
      if (!paymentMap.has(methodLabel)) {
        paymentMap.set(methodLabel, { method: methodLabel, count: 0, collected: 0, due: 0, billed: 0 });
      }
      const pmEntry = paymentMap.get(methodLabel);
      if (incrementBill) pmEntry.count += 1;
      pmEntry.billed = Math.round(pmEntry.billed + billedDelta);
      pmEntry.collected = Math.round(pmEntry.collected + collectedDelta);
      pmEntry.due = Math.round(pmEntry.due + dueDelta);
    }

    fSales.forEach((s) => {
      const amt = Math.max(0, toNumber(s.total ?? s.amount ?? 0, 2));
      const hasPaidField = s.paidAmount !== undefined || s.paid !== undefined;
      const paidAmt = hasPaidField
        ? Math.min(amt, Math.max(0, toNumber(s.paidAmount ?? s.paid ?? 0, 2)))
        : amt;
      const dueAmt = Math.max(0, Math.round(amt - paidAmt));
      const disc = Math.max(0, toNumber(s.discount ?? s.disc ?? 0, 2));
      const deliv = Math.max(0, toNumber(s.deliveryCharge ?? s.delivery ?? 0, 2));

      totalSales += amt;
      totalPaid += paidAmt;
      totalDue += dueAmt;
      totalDiscount += disc;
      totalDelivery += deliv;

      const effectiveSplits = getSaleEffectiveSplits(s);
      if (effectiveSplits.length > 0) {
        effectiveSplits.forEach((sp, idx) => {
          const isFirst = idx === 0;
          addPaymentMethodBucket(
            sp.method,
            sp.amount,
            isFirst ? dueAmt : 0,
            sp.amount + (isFirst ? dueAmt : 0),
            true
          );
        });
      } else {
        const fallbackLabel = normalizePaymentLabel(s.paymentMethod || s.method || (dueAmt > 0 ? "বাকি (Due)" : "ক্যাশ"));
        addPaymentMethodBucket(fallbackLabel, paidAmt, dueAmt, amt, true);
      }

      const smLabel = String(
        s.salesmanName ||
        s.salesmanId ||
        s.soldBy ||
        s.createdBy ||
        s.userId ||
        "POS Counter"
      ).trim() || "POS Counter";
      if (!salesmanMap.has(smLabel)) {
        salesmanMap.set(smLabel, { salesman: smLabel, bills: 0, amount: 0 });
      }
      const smEntry = salesmanMap.get(smLabel);
      smEntry.bills += 1;
      smEntry.amount = Math.round(smEntry.amount + amt);

      const rawItems = extractItemsFromSaleRecord(s);
      rawItems.forEach((rawIt) => {
        const norm = normalizeSaleItem(rawIt);
        if (!norm) return;
        const matchedProd = products.find(
          (p) =>
            (norm.id && p.id === norm.id) ||
            (norm.sku && p.sku && p.sku.toLowerCase() === norm.sku.toLowerCase()) ||
            p.name.toLowerCase() === norm.name.toLowerCase()
        );
        const unitCost = toNumber(
          rawIt.costPrice ?? rawIt.buyPrice ?? (matchedProd ? matchedProd.costPrice : 0),
          2
        );
        const itemCogs = unitCost * norm.qty;
        cogs += itemCogs;

        const pKey = (matchedProd ? matchedProd.sku : norm.sku) || norm.name.toLowerCase();
        if (!productMap.has(pKey)) {
          productMap.set(pKey, {
            sku: (matchedProd && matchedProd.sku) || norm.sku || "-",
            name: (matchedProd && matchedProd.name) || norm.name,
            qty: 0,
            unit: norm.unit || (matchedProd && matchedProd.size) || "",
            revenue: 0,
            profit: 0
          });
        }
        const pEntry = productMap.get(pKey);
        pEntry.qty = toNumber(pEntry.qty + norm.qty, 3);
        pEntry.revenue = Math.round(pEntry.revenue + norm.amount);
        pEntry.profit = Math.round(pEntry.profit + (norm.amount - itemCogs));
      });

      if (!rawItems.length && typeof s.cogs === "number") {
        cogs += toNumber(s.cogs, 2);
      }
    });

    const totalExpense = fExpenses.reduce((sum, e) => sum + toNumber(e.amount, 2), 0);
    const grossProfit = totalSales - cogs;
    const netProfit = grossProfit - totalExpense;

    return {
      bounds: bounds,
      billCount: fSales.length,
      totalSales: Math.round(totalSales),
      totalPaid: Math.round(totalPaid),
      totalDue: Math.round(totalDue),
      totalDiscount: Math.round(totalDiscount),
      totalDelivery: Math.round(totalDelivery),
      grossProfit: Math.round(grossProfit),
      netProfit: Math.round(netProfit),
      payments: Array.from(paymentMap.values()).sort((a, b) => b.collected - a.collected || b.billed - a.billed),
      salesmen: Array.from(salesmanMap.values()).sort((a, b) => b.amount - a.amount),
      products: Array.from(productMap.values()).sort((a, b) => b.revenue - a.revenue)
    };
  }

  function buildStockMovements() {
    const logs = [];

    readStockLog().forEach((a) => {
      const t = ADJUST_TYPES[a.type];
      const extra = [a.sku, a.billNo ? "বিল #" + a.billNo : "", a.note, a.by].filter(Boolean).join(" • ");
      logs.push({
        date: String(a.date || "").slice(0, 10) || "-",
        type: t ? t.label : "অ্যাডজাস্টমেন্ট",
        detail: (a.productName || "পণ্য") + (extra ? " (" + extra + ")" : ""),
        deltaText: (a.delta > 0 ? "+" : "−") + formatQty(Math.abs(a.delta)),
        isPositive: a.delta > 0
      });
    });

    purchases.forEach((p) => {
      logs.push({
        date: String(p.date || "").slice(0, 10) || "-",
        type: "ক্রয় (Purchase)",
        detail: (p.productName || "পণ্য") + (p.supplierName ? " • " + p.supplierName : ""),
        deltaText: "+" + formatQty(p.qty),
        isPositive: true
      });
    });

    Object.keys(bulkStockMap).forEach((pid) => {
      const b = bulkStockMap[pid];
      if (!b || !b.lastPacketsCreated) return;
      logs.push({
        date: String(b.updatedAt || "").slice(0, 10) || "-",
        type: "বাল্ক → প্যাকেট",
        detail: b.productName || "পণ্য",
        deltaText: "+" + formatQty(b.lastPacketsCreated) + " pkt",
        isPositive: true
      });
    });

    sales.forEach((s, idx) => {
      const sDate = String(s.date || s.createdAt || "").slice(0, 10) || "-";
      const billId = String(s.id || s.invoiceId || s.receiptNo || "BILL-" + (idx + 1));
      const items = extractItemsFromSaleRecord(s).map(normalizeSaleItem).filter(Boolean);
      if (items.length) {
        items.forEach((it) => {
          logs.push({
            date: sDate,
            type: "POS বিক্রয়",
            detail: it.name + " (বিল #" + billId + ")",
            deltaText: "−" + formatQty(it.qty),
            isPositive: false
          });
        });
      }
    });

    logs.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return logs.slice(0, 25);
  }

  function renderSalesReportPanel() {
    if (!$("panel-sales-report")) return;
    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const rep = computeDetailedSalesReport(bounds);

    if ($("rep-total-sales")) {
      $("rep-total-sales").innerHTML =
        formatMoney(rep.totalSales) +
        '<div class="muted-sub" style="font-size:12px;margin-top:2px;">আদায়: <b class="pos-val">' +
        formatMoney(rep.totalPaid) +
        '</b> • বাকি: <b class="neg-val">' +
        formatMoney(rep.totalDue) +
        "</b></div>";
    }
    if ($("rep-total-discount")) $("rep-total-discount").textContent = formatMoney(rep.totalDiscount);
    if ($("rep-total-delivery")) $("rep-total-delivery").textContent = formatMoney(rep.totalDelivery);
    if ($("rep-gross-profit")) {
      $("rep-gross-profit").textContent = formatMoney(rep.grossProfit);
      $("rep-gross-profit").className = "v " + (rep.grossProfit >= 0 ? "pos-val" : "neg-val");
    }
    if ($("rep-net-profit")) {
      $("rep-net-profit").textContent = formatMoney(rep.netProfit);
      $("rep-net-profit").className = "v " + (rep.netProfit >= 0 ? "pos-val" : "neg-val");
    }

    if ($("rep-payment-tbody")) {
      $("rep-payment-tbody").innerHTML = rep.payments.length
        ? rep.payments.map((pm) => {
            const detailLine =
              pm.due > 0
                ? '<div class="muted-sub">বিল: ' + formatMoney(pm.billed) + ' • বাকি: <span class="neg-val">' + formatMoney(pm.due) + "</span></div>"
                : "";
            return (
              "<tr>" +
                "<td><b>" + escapeHtml(pm.method) + "</b></td>" +
                "<td>" + pm.count + "</td>" +
                "<td><b>" + formatMoney(pm.collected) + "</b>" + detailLine + "</td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="3" class="empty-cell">নির্বাচিত সময়ে বিক্রয় তথ্য নেই</td></tr>';
    }

    if ($("rep-salesman-tbody")) {
      $("rep-salesman-tbody").innerHTML = rep.salesmen.length
        ? rep.salesmen.map((sm) =>
            "<tr>" +
              "<td><b>" + escapeHtml(sm.salesman) + "</b></td>" +
              "<td>" + sm.bills + "</td>" +
              "<td><b>" + formatMoney(sm.amount) + "</b></td>" +
            "</tr>"
          ).join("")
        : '<tr><td colspan="3" class="empty-cell">নির্বাচিত সময়ে সেলসম্যান রিপোর্ট নেই</td></tr>';
    }

    if ($("rep-product-tbody")) {
      $("rep-product-tbody").innerHTML = rep.products.length
        ? rep.products.map((pr) =>
            "<tr>" +
              "<td>" + escapeHtml(pr.sku) + "</td>" +
              "<td><b>" + escapeHtml(pr.name) + "</b></td>" +
              "<td>" + formatQty(pr.qty) + (pr.unit ? " " + escapeHtml(pr.unit) : "") + "</td>" +
              "<td><b>" + formatMoney(pr.revenue) + "</b></td>" +
              '<td class="' + (pr.profit >= 0 ? "pos-val" : "neg-val") + '"><b>' + formatMoney(pr.profit) + "</b></td>" +
            "</tr>"
          ).join("")
        : '<tr><td colspan="5" class="empty-cell">নির্বাচিত সময়ে পণ্যভিত্তিক বিক্রয় নেই</td></tr>';
    }
  }

  // ===== প্রতিটি পণ্যের আলাদা সর্বনিম্ন স্টক =====
  const MIN_STOCK_KEY = "ts_min_stock_v1";

  function readMinStock() {
    try { return JSON.parse(localStorage.getItem(MIN_STOCK_KEY)) || {}; } catch (_) { return {}; }
  }

  function minStockOf(p, map) {
    const v = (map || readMinStock())[p.sku || p.id];
    return v === undefined ? LOW_STOCK_THRESHOLD : Number(v);
  }

  function saveMinStock(list, value) {
    const map = readMinStock();
    list.forEach((p) => { map[p.sku || p.id] = value; });
    localStorage.setItem(MIN_STOCK_KEY, JSON.stringify(map));
  }

  // অর্ডার দেওয়া কিন্তু এখনো ক্রয়ে না আসা পণ্য: নাম → তারিখ
  function orderedMap() {
    const map = new Map();
    (readJSON("ts_pos_v1", []) || []).forEach((po) => {
      if (po && po.orderedAt && po.status !== "received" && !map.has(po.productName)) map.set(po.productName, po.orderedAt);
    });
    return map;
  }

  function ensureMinStockForm() {
    const tbody = $("stk-alert-tbody");
    const wrap = tbody && tbody.closest(".acc-table-wrap");
    if (!wrap || $("min-stock-box")) return;

    const box = document.createElement("div");
    box.id = "min-stock-box";
    box.innerHTML =
      '<form id="min-one-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="min-prod">পণ্য</label><input id="min-prod" type="text" list="min-prod-list" autocomplete="off" placeholder="নাম বা SKU লিখুন..." required /><datalist id="min-prod-list"></datalist></div>' +
        '<div class="acc-field"><label for="min-qty">সর্বনিম্ন স্টক</label><input id="min-qty" type="number" min="0" step="any" required /></div>' +
        '<button type="submit" class="btn-sm">এই পণ্যে সেভ</button>' +
      "</form>" +
      '<form id="min-cat-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="min-cat">অথবা পুরো ক্যাটাগরি</label><select id="min-cat"></select></div>' +
        '<div class="acc-field"><label for="min-cat-qty">সর্বনিম্ন স্টক</label><input id="min-cat-qty" type="number" min="0" step="any" required /></div>' +
        '<button type="submit" class="btn-sm">ক্যাটাগরিতে সেভ</button>' +
      "</form>" +
      '<p id="min-msg" style="margin:6px 0;font-weight:600"></p>';
    wrap.parentNode.insertBefore(box, wrap);
    const title = wrap.parentNode.querySelector("h2");
    if (title) title.textContent = "স্টক অ্যালার্ট ও লো-স্টক তালিকা";

    const say = (text) => { $("min-msg").textContent = text; };

    $("min-prod").addEventListener("input", function () {
      const p = resolveProductFromInput($("min-prod").value);
      if (p) $("min-qty").value = minStockOf(p);
      say(p ? p.name + " • এখন স্টক " + formatQty(p.stock) : "");
    });

    $("min-one-form").addEventListener("submit", function (e) {
      e.preventDefault();
      const p = resolveProductFromInput($("min-prod").value);
      if (!p) return say("তালিকা থেকে সঠিক পণ্য বাছুন।");
      const v = Math.max(0, toNumber($("min-qty").value, 3));
      saveMinStock([p], v);
      renderInventoryStockPanel();
      $("min-prod").value = "";
      $("min-qty").value = "";
      say("সেভ হয়েছে: " + p.name + " → " + formatQty(v));
    });

    $("min-cat-form").addEventListener("submit", function (e) {
      e.preventDefault();
      const cat = $("min-cat").value;
      const list = products.filter((p) => p.category === cat);
      const v = Math.max(0, toNumber($("min-cat-qty").value, 3));
      if (!cat || !list.length) return say("ক্যাটাগরি বাছুন।");
      if (!window.confirm(cat + " ক্যাটাগরির " + list.length + "টি পণ্যে সর্বনিম্ন স্টক " + v + " করবেন?")) return;
      saveMinStock(list, v);
      renderInventoryStockPanel();
      say("সেভ হয়েছে: " + list.length + "টি পণ্য → " + formatQty(v));
    });
  }

  function fillMinStockLists() {
    if (!$("min-stock-box")) return;
    $("min-prod-list").innerHTML = products.map((p) => '<option value="' + escapeHtml(p.name) + '">' + escapeHtml(p.sku) + "</option>").join("");
    const chosen = $("min-cat").value;
    const cats = Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort();
    $("min-cat").innerHTML = '<option value="">ক্যাটাগরি বাছুন...</option>' +
      cats.map((c) => '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + "</option>").join("");
    $("min-cat").value = chosen;
  }

  function renderInventoryStockPanel() {
    if (!$("panel-inventory-stock")) return;

    let totalCostVal = 0;
    let totalSellVal = 0;
    const lowStockItems = [];
    const minMap = readMinStock();
    const ordered = orderedMap();
    ensureMinStockForm();
    fillMinStockLists();

    products.forEach((p) => {
      const st = Math.max(0, toNumber(p.stock, 3));
      const cPrice = Math.max(0, toNumber(p.costPrice, 2));
      const sPrice = Math.max(0, toNumber(p.sellPrice, 2));
      totalCostVal += st * cPrice;
      totalSellVal += st * sPrice;

      if (st <= minStockOf(p, minMap)) {
        lowStockItems.push({
          min: minStockOf(p, minMap),
          sku: p.sku || "-",
          name: p.name,
          stock: st,
          isOut: st <= 0
        });
      }
    });

    lowStockItems.sort((a, b) => a.stock - b.stock);

    if ($("stk-total-items")) $("stk-total-items").textContent = String(products.length);
    if ($("stk-alert-count")) {
      $("stk-alert-count").textContent = String(lowStockItems.length);
      $("stk-alert-count").className = "v " + (lowStockItems.length > 0 ? "neg-val" : "pos-val");
    }
    if ($("stk-cost-value")) $("stk-cost-value").textContent = formatMoney(totalCostVal);
    if ($("stk-sell-value")) $("stk-sell-value").textContent = formatMoney(totalSellVal);

    if ($("stk-alert-tbody")) {
      $("stk-alert-tbody").innerHTML = lowStockItems.length
        ? lowStockItems.map((it) =>
            "<tr>" +
              "<td>" + escapeHtml(it.sku) + "</td>" +
              "<td><b>" + escapeHtml(it.name) + "</b></td>" +
              '<td class="neg-val"><b>' + formatQty(it.stock) + "</b><br><small>সর্বনিম্ন " + formatQty(it.min) + "</small></td>" +
              "<td>" + (it.isOut ? '<span class="badge-warn">স্টক শেষ (Out)</span>' : '<span class="badge-warn">লো স্টক</span>') +
                (ordered.has(it.name) ? '<br><small style="color:#1d4ed8;font-weight:700;">অর্ডার দেওয়া হয়েছে • ' + escapeHtml(ordered.get(it.name)) + "</small>" : "") + "</td>" +
            "</tr>"
          ).join("")
        : '<tr><td colspan="4" class="empty-cell"><span class="badge-ok">সব পণ্যের স্টক স্বাভাবিক আছে</span></td></tr>';
    }

    renderStockSkuList();

    const movements = buildStockMovements();
    if ($("stk-movement-tbody")) {
      $("stk-movement-tbody").innerHTML = movements.length
        ? movements.map((mv) =>
            "<tr>" +
              "<td>" + escapeHtml(mv.date) + "</td>" +
              "<td><b>" + escapeHtml(mv.type) + "</b></td>" +
              "<td>" + escapeHtml(mv.detail) + "</td>" +
              '<td class="' + (mv.isPositive ? "pos-val" : "neg-val") + '"><b>' + escapeHtml(mv.deltaText) + "</b></td>" +
            "</tr>"
          ).join("")
        : '<tr><td colspan="4" class="empty-cell">কোনো স্টক মুভমেন্ট রেকর্ড নেই</td></tr>';
    }
  }

  function downloadCSV(filename, headers, rows) {
    const csvLines = [headers.map((h) => '"' + String(h).replace(/"/g, '""') + '"').join(",")];
    rows.forEach((r) => {
      csvLines.push(r.map((cell) => '"' + String(cell ?? "").replace(/"/g, '""') + '"').join(","));
    });
    const blob = new Blob(["\uFEFF" + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // কাস্টমার স্টেটমেন্ট ও বিক্রয় রিপোর্টের একই সাজ
  function printStyle() {
    return (
        "<style>" +
          "@media print{.print-sheet .print-header{display:none}}" +
          ".st{color:#111;font-size:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
          ".st-head{display:flex;justify-content:space-between;align-items:center;background:#1f4e79;color:#fff;padding:12px 16px}" +
          ".st-head h1{margin:0;font-size:22px}.st-head small{display:block;font-size:12px;font-weight:400}" +
          ".st-head img{height:54px;background:#fff;border-radius:6px;padding:4px 10px}" +
          ".st-shop{text-align:center;padding:8px;border-bottom:2px solid #9db3d1}" +
          ".st-meta{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;padding:10px 0}" +
          ".st-meta b{display:inline-block;width:130px}" +
          ".st h3{margin:12px 0 6px;font-size:13px;color:#1f4e79}" +
          ".st table{width:100%;border-collapse:collapse}" +
          ".st th{background:#2f5597;color:#fff;border:1px solid #1f4e79;padding:7px 6px;text-align:center}" +
          ".st td{border:1px solid #9db3d1;padding:6px 8px;vertical-align:middle}" +
          ".st .c{text-align:center}.st .n{text-align:right;white-space:nowrap}" +
          ".st tr{break-inside:avoid}" +
          ".st .total td{background:#dfe6f3;font-weight:700}.st .due td{color:#b02418;font-weight:700;font-size:14px}" +
        "</style>"
    );
  }

  function printSalesReportSection() {
    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const rep = computeDetailedSalesReport(bounds);
    if (!$("print-body")) return;
    const dmy = (iso) => String(iso || "").split("-").reverse().join("/");
    const info = (label, val) => "<div><b>" + label + "</b><span>" + escapeHtml(val) + "</span></div>";
    const line = (label, val, cls) => '<tr class="' + (cls || "") + '"><td class="n">' + label + '</td><td class="n" style="width:22%">' + val + "</td></tr>";
    const empty = (cols, text) => '<tr><td colspan="' + cols + '" class="c">' + text + "</td></tr>";

    const pmRows = rep.payments.map((pm) =>
      "<tr><td>" + escapeHtml(pm.method) + '</td><td class="c">' + pm.count + '</td><td class="n">' + formatMoney(pm.collected) + "</td></tr>"
    ).join("") || empty(3, "কোনো পেমেন্ট নেই");

    const prRows = rep.products.map((pr, i) =>
      '<tr><td class="c">' + (i + 1) + "</td><td>" + escapeHtml(pr.sku) + "</td><td>" + escapeHtml(pr.name) + '</td><td class="c">' + formatQty(pr.qty) +
      '</td><td class="n">' + formatMoney(pr.revenue) + '</td><td class="n">' + formatMoney(pr.profit) + "</td></tr>"
    ).join("") || empty(6, "কোনো বিক্রি নেই");

    $("print-body").innerHTML =
      printStyle() +
      '<div class="st">' +
        '<div class="st-head"><h1>বিক্রয় ও বাকি রিপোর্ট<small>Sales &amp; Due Report</small></h1><img src="images/townstore-logo.png" alt="TownStore"></div>' +
        '<div class="st-shop">H-11, R-12, Merul Badda, DIT project, Dhaka &nbsp;•&nbsp; 01720003870</div>' +
        '<div class="st-meta">' +
          info("হিসাবের সময়", dmy(bounds.from) + " – " + dmy(bounds.to)) + info("মোট বিল", rep.billCount + "টি") +
          info("রিপোর্টের তারিখ", new Date().toLocaleDateString("en-GB")) +
        "</div>" +
        "<h3>পেমেন্ট মাধ্যম অনুযায়ী আদায়</h3>" +
        '<table><thead><tr><th>মাধ্যম</th><th style="width:16%">বিল সংখ্যা</th><th style="width:22%">আদায়</th></tr></thead><tbody>' + pmRows + "</tbody></table>" +
        "<h3>পণ্যভিত্তিক বিক্রি</h3>" +
        '<table><thead><tr><th style="width:7%">ক্রমিক</th><th style="width:12%">SKU</th><th>প্রোডাক্টের নাম</th><th style="width:10%">পরিমাণ</th><th style="width:15%">বিক্রি</th><th style="width:15%">আনুমানিক লাভ</th></tr></thead><tbody>' + prRows + "</tbody></table>" +
        "<h3>সারসংক্ষেপ</h3>" +
        "<table><tbody>" +
          line("মোট ছাড়", formatMoney(rep.totalDiscount)) +
          line("ডেলিভারি চার্জ", formatMoney(rep.totalDelivery)) +
          line("মোট বিক্রি", formatMoney(rep.totalSales), "total") +
          line("পরিশোধ", formatMoney(rep.totalPaid)) +
          line("আনুমানিক মোট লাভ", formatMoney(rep.grossProfit)) +
          line("আনুমানিক নিট লাভ", formatMoney(rep.netProfit), "total") +
          line("এই সময়ের বিক্রিতে বাকি", formatMoney(rep.totalDue), "due") +
        "</tbody></table>" +
      "</div>";

    if ($("print-sheet")) $("print-sheet").setAttribute("aria-hidden", "false");
    const logo = $("print-body").querySelector("img");
    if (logo && !logo.complete) logo.onload = logo.onerror = () => window.print();
    else window.print();
  }

  function printStockSummarySection() {
    let totalCostVal = 0;
    let totalSellVal = 0;
    const rows = products.map((p) => {
      const st = Math.max(0, toNumber(p.stock, 3));
      const cVal = st * Math.max(0, toNumber(p.costPrice, 2));
      const sVal = st * Math.max(0, toNumber(p.sellPrice, 2));
      totalCostVal += cVal;
      totalSellVal += sVal;
      return "<tr><td>" + escapeHtml(p.sku || "-") + "</td><td>" + escapeHtml(p.name) + '</td><td style="text-align:right">' + formatQty(st) + '</td><td style="text-align:right">' + formatMoney(cVal) + '</td><td style="text-align:right">' + formatMoney(sVal) + "</td></tr>";
    }).join("") || '<tr><td colspan="5" style="text-align:center">No products</td></tr>';

    if ($("print-title")) $("print-title").textContent = "TownStore — ইনভেন্টরি ও স্টক ভ্যালুয়েশন রিপোর্ট";
    if ($("print-meta")) {
      $("print-meta").textContent = "Total SKUs: " + products.length + " | Cost Value: " + formatMoney(totalCostVal) + " | Sell Value: " + formatMoney(totalSellVal);
    }
    if ($("print-body")) {
      $("print-body").innerHTML =
        '<table class="print-table"><thead><tr><th>SKU</th><th>Product</th><th style="text-align:right">Stock</th><th style="text-align:right">Cost Value</th><th style="text-align:right">Sell Value</th></tr></thead><tbody>' + rows + "</tbody></table>";
    }
    if ($("print-sheet")) $("print-sheet").setAttribute("aria-hidden", "false");
    window.print();
  }

  function bindReportAndStockActions() {
    if ($("btn-export-sales-csv")) {
      $("btn-export-sales-csv").addEventListener("click", function () {
        const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
        const rep = computeDetailedSalesReport(bounds);
        const csvRows = rep.products.map((p) => [p.sku, p.name, p.qty, p.unit, p.revenue, p.profit]);
        downloadCSV(
          "townstore-sales-report-" + bounds.from + "-to-" + bounds.to + ".csv",
          ["SKU", "Product Name", "Sold Qty", "Unit", "Revenue (BDT)", "Est. Profit (BDT)"],
          csvRows
        );
      });
    }

    if ($("btn-print-sales-report")) {
      $("btn-print-sales-report").addEventListener("click", printSalesReportSection);
    }

    if ($("btn-export-stock-csv")) {
      $("btn-export-stock-csv").addEventListener("click", function () {
        const csvRows = products.map((p) => {
          const st = Math.max(0, toNumber(p.stock, 3));
          const cP = Math.max(0, toNumber(p.costPrice, 2));
          const sP = Math.max(0, toNumber(p.sellPrice, 2));
          return [p.sku || "", p.name, st, cP, sP, st * cP, st * sP];
        });
        downloadCSV(
          "townstore-stock-summary-" + todayISO() + ".csv",
          ["SKU", "Product Name", "Stock", "Cost Price", "Sell Price", "Total Cost Value", "Total Sell Value"],
          csvRows
        );
      });
    }

    if ($("btn-print-stock-report")) {
      $("btn-print-stock-report").addEventListener("click", printStockSummarySection);
    }
  }

  function addPurchase(opts) {
    const prod = products.find((p) => p.id === String(opts.productId));
    const q = toNumber(opts.qty, 3);
    const cost = toNumber(opts.unitCost, 2);
    if (!prod || q <= 0) {
      return { ok: false, message: "সঠিক পণ্য ও পরিমাণ নির্বাচন করুন।" };
    }

    const totalCost = Math.round(q * cost);
    const paid = Math.min(totalCost, Math.max(0, toNumber(opts.paidAmount, 2)));
    const dueAmt = Math.max(0, totalCost - paid);
    const phone = cleanPhone(opts.supplierPhone);
    const supName = String(opts.supplierName || "").trim() || "সাধারণ সাপ্লায়ার";

    const prevCost = prod.costPrice;
    prod.stock = toNumber(prod.stock + q, 3);
    if (cost > 0) prod.costPrice = cost;

    const entry = {
      id: "PUR-" + Date.now(),
      date: opts.date || todayISO(),
      supplierName: supName,
      supplierPhone: phone,
      productId: prod.id,
      productName: prod.name,
      qty: q,
      unitCost: cost,
      prevCost: prevCost,
      totalCost: totalCost,
      paidAmount: paid,
      dueAmount: dueAmt,
      note: String(opts.note || "").trim()
    };
    if (paid > 0) {
      entry.paymentMethod = normalizePaymentLabel(opts.paymentMethod);
      entry.paymentRef = String(opts.paymentRef || "").trim();
      entry.paidBy = typeof currentUserName === "function" ? currentUserName() : "";
    }
    purchases.unshift(entry);

    if (dueAmt > 0) {
      dues.unshift({
        id: "DUE-" + Date.now(),
        date: entry.date,
        partyType: "supplier",
        partyName: supName,
        partyPhone: phone,
        direction: "payable",
        paymentMethod: "বাকি",
        amount: dueAmt,
        paid: 0,
        balance: dueAmt,
        refId: entry.id,
        status: "due",
        note: "ক্রয় বাকি (" + prod.name + ")"
      });
    }

    saveAccountsState();
    return { ok: true, entry: entry };
  }
  window.__tsConvertPO = function (po) {
    if (typeof addPurchase !== "function") {
      return { ok: false, message: "addPurchase পাওয়া যায়নি।" };
    }
    const res = addPurchase({
      date: po.date || (typeof todayISO === "function" ? todayISO() : new Date().toISOString().slice(0, 10)),
      productId: po.productId,
      qty: po.qty,
      unitCost: po.unitCost,
      supplierName: po.supplierName || "সাধারণ সাপ্লায়ার",
      supplierPhone: po.supplierPhone || "",
      paidAmount: 0,
      note: po.note ? "PO: " + po.note : "PO থেকে ক্রয়"
    });
    if (res && res.ok !== false && typeof saveAccountsState === "function") {
      saveAccountsState();
    }
    return res;
  };

  function addExpense(opts) {
    const amt = toNumber(opts.amount, 2);
    if (amt <= 0) {
      return { ok: false, message: "খরচের সঠিক পরিমাণ লিখুন।" };
    }

    const entry = {
      id: "EXP-" + Date.now(),
      date: opts.date || todayISO(),
      category: String(opts.category || "অন্যান্য খরচ").trim(),
      amount: Math.round(amt),
      paymentMethod: String(opts.paymentMethod || "ক্যাশ").trim(),
      note: String(opts.note || "").trim()
    };
    expenses.unshift(entry);
    saveAccountsState();
    return { ok: true, entry: entry };
  }

  function addDue(opts) {
    const amt = toNumber(opts.amount, 2);
    const name = String(opts.partyName || "").trim();
    if (!name || amt <= 0) {
      return { ok: false, message: "নাম ও বকেয়ার সঠিক টাকা লিখুন।" };
    }
    const phone = cleanPhone(opts.partyPhone);
    const rounded = Math.round(amt);
    const dir = opts.direction === "payable" ? "payable" : "receivable";
    const payMethod = String(opts.paymentMethod || "হোম ডেলিভারি (পরে জানা যাবে / পেন্ডিং)").trim();

    const entry = {
      id: "DUE-" + Date.now(),
      date: opts.date || todayISO(),
      partyType: opts.partyType === "supplier" ? "supplier" : "customer",
      partyName: name,
      partyPhone: phone,
      direction: dir,
      paymentMethod: payMethod,
      amount: rounded,
      paid: 0,
      balance: rounded,
      status: "due",
      note: String(opts.note || "").trim(),
      payments: []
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
    return { ok: true, entry: entry };
  }

  function allocateSplitsToCut(splitsQueue, cutAmount) {
    let needed = Math.round(cutAmount);
    const allocated = [];
    for (let i = 0; i < splitsQueue.length && needed > 0; i++) {
      const bucket = splitsQueue[i];
      if (bucket.amount <= 0) continue;
      const take = Math.min(bucket.amount, needed);
      bucket.amount = Math.max(0, Math.round(bucket.amount - take));
      needed = Math.max(0, Math.round(needed - take));
      allocated.push({ method: bucket.method, amount: take });
    }
    return allocated;
  }

  function settleDue(dueId, splitsOrAmount, fallbackMethod) {
    const item = dues.find((d) => d.id === dueId);
    if (!item) return { ok: false, message: "বাকির হিসাব পাওয়া যায়নি।" };

    const rawSplits = Array.isArray(splitsOrAmount)
      ? normalizeSplitsArray(splitsOrAmount)
      : normalizeSplitsArray([{ method: fallbackMethod || "ক্যাশ", amount: splitsOrAmount }]);

    const requestedTotal = rawSplits.reduce((s, sp) => s + sp.amount, 0);
    const pay = Math.min(item.balance, Math.max(0, requestedTotal));
    if (pay <= 0) return { ok: false, message: "পরিশোধের পরিমাণ 0-এর বেশি হতে হবে।" };

    const splitsQueue = rawSplits.map((sp) => ({ method: sp.method, amount: sp.amount }));
    const appliedSplits = allocateSplitsToCut(splitsQueue, pay);
    const summaryLabel = formatSplitsSummary(appliedSplits);

    item.paid = Math.round((item.paid || 0) + pay);
    item.balance = Math.max(0, Math.round(item.amount - item.paid));
    item.status = item.balance <= 0 ? "paid" : "partial";
    item.paymentMethod = summaryLabel;
    item.settledAt = todayISO();

    if (!Array.isArray(item.payments)) item.payments = [];
    item.payments.push({
      date: todayISO(),
      amount: pay,
      method: summaryLabel,
      splits: appliedSplits
    });

    if (item.saleId) {
      updateLinkedPosSale(item.saleId, pay, appliedSplits, item.balance <= 0);
    }

    if (item.partyType === "customer" && item.direction === "receivable") {
      const key = item.partyPhone || item.partyName;
      if (customers[key]) {
        customers[key].due = Math.max(0, Math.round((customers[key].due || 0) - pay));
      }
    }

    saveAccountsState();
    return { ok: true, item: item, paidNow: pay, method: summaryLabel, splits: appliedSplits };
  }

  function settleCustomerTotalDue(partyKey, splitsOrAmount, fallbackMethod) {
    const rawSplits = Array.isArray(splitsOrAmount)
      ? normalizeSplitsArray(splitsOrAmount)
      : normalizeSplitsArray([{ method: fallbackMethod || "ক্যাশ", amount: splitsOrAmount }]);

    const targetDues = dues
      .filter((d) => d.direction !== "payable" && toNumber(d.balance, 2) > 0 && getPartyKey(d.partyName, d.partyPhone) === partyKey)
      .slice()
      .reverse();

    const totalAvail = targetDues.reduce((s, d) => s + Math.max(0, toNumber(d.balance, 2)), 0);
    const requestedTotal = rawSplits.reduce((s, sp) => s + sp.amount, 0);
    let remainingPay = Math.min(totalAvail, Math.max(0, requestedTotal));
    if (remainingPay <= 0 || targetDues.length === 0) {
      return { ok: false, message: "পরিশোধের সঠিক টাকা লিখুন।" };
    }

    const actuallyPaid = remainingPay;
    const splitsQueue = rawSplits.map((sp) => ({ method: sp.method, amount: sp.amount }));
    const overallAppliedSplits = [];
    let customerName = "";
    let customerPhone = "";

    targetDues.forEach((d) => {
      if (remainingPay <= 0) return;
      customerName = d.partyName || customerName;
      customerPhone = cleanPhone(d.partyPhone) || customerPhone;
      const curBal = Math.max(0, toNumber(d.balance, 2));
      const cut = Math.min(curBal, remainingPay);
      remainingPay = Math.max(0, Math.round(remainingPay - cut));

      const cutSplits = allocateSplitsToCut(splitsQueue, cut);
      cutSplits.forEach((cs) => overallAppliedSplits.push(cs));
      const cutSummary = formatSplitsSummary(cutSplits);

      d.paid = Math.round((d.paid || 0) + cut);
      d.balance = Math.max(0, Math.round(d.amount - d.paid));
      d.status = d.balance <= 0 ? "paid" : "partial";
      d.paymentMethod = cutSummary;
      d.settledAt = todayISO();

      if (!Array.isArray(d.payments)) d.payments = [];
      d.payments.push({
        date: todayISO(),
        amount: cut,
        method: cutSummary,
        splits: cutSplits
      });

      if (d.saleId) {
        updateLinkedPosSale(d.saleId, cut, cutSplits, d.balance <= 0);
      }
    });

    const custKey = customerPhone || customerName;
    if (custKey && customers[custKey]) {
      customers[custKey].due = Math.max(0, Math.round((customers[custKey].due || 0) - actuallyPaid));
    }

    const mergedOverall = normalizeSplitsArray(overallAppliedSplits);
    saveAccountsState();
    return {
      ok: true,
      paidNow: actuallyPaid,
      remainingDue: Math.max(0, Math.round(totalAvail - actuallyPaid)),
      method: formatSplitsSummary(mergedOverall),
      splits: mergedOverall
    };
  }

  // হিসাব করে, কিছু সেভ করে না: বাল্ক থেকে কত কমবে ও প্যাকেটের কেনা দাম কত হবে
  function planBulk(opts) {
    const prod = products.find((p) => p.id === String(opts.productId));
    const source = products.find((p) => p.id === String(opts.sourceId));
    if (!source) return { ok: false, message: "বাল্ক পণ্য তালিকা থেকে বাছুন।" };
    if (!prod) return { ok: false, message: "প্যাকেট পণ্য তালিকা থেকে বাছুন।" };
    if (prod.id === source.id) return { ok: false, message: "বাল্ক পণ্য আর প্যাকেট পণ্য আলাদা হতে হবে।" };

    const bulk = toBaseUnits(opts.bulkQty, opts.bulkUnit);
    const packet = toBaseUnits(opts.packetSize, opts.packetUnit);
    if (bulk.baseUnit !== packet.baseUnit) {
      return { ok: false, message: "একক মিলছে না। ওজন, লিটার আর পিস একসাথে মেশানো যাবে না।" };
    }
    const result = calcBulkToPacket(opts);
    if (result.packetsCount <= 0) return { ok: false, message: "অন্তত 1টি প্যাকেট হওয়ার মতো পরিমাণ দিন।" };

    const unitSize = toBaseUnits(1, opts.bulkUnit).baseQty; // বাল্ক স্টক এই এককে গোনা হয়
    const perPacket = result.packetBaseSize / unitSize;
    const used = toNumber(result.packetsCount * perPacket, 3);
    if (used > source.stock) {
      return { ok: false, message: "বাল্ক স্টকে আছে " + formatQty(source.stock) + " " + opts.bulkUnit + ", লাগবে " + formatQty(used) + "।" };
    }
    return {
      ok: true, result: result, product: prod, source: source, used: used,
      left: toNumber(source.stock - used, 3),
      packetCost: toNumber(source.costPrice * perPacket, 2)
    };
  }

  function applyBulkConversion(opts) {
    const plan = planBulk(opts);
    if (!plan.ok) return plan;

    plan.source.stock = plan.left;
    plan.product.stock = toNumber(plan.product.stock + plan.result.packetsCount, 3);
    if (plan.packetCost > 0) plan.product.costPrice = plan.packetCost;

    bulkStockMap[plan.product.id] = {
      productName: plan.product.name,
      baseUnit: plan.result.baseUnit,
      remainderBaseQty: 0, // বাকি মাল বাল্ক পণ্যের স্টকেই থাকে
      sourceName: plan.source.name,
      sourceLeft: plan.left,
      sourceUnit: opts.bulkUnit,
      lastPacketsCreated: plan.result.packetsCount,
      updatedAt: todayISO()
    };

    saveAccountsState();
    return plan;
  }

  // ৬: ভুল ক্রয় মোছা (স্টক, সাপ্লায়ার বাকি ও কেনা দাম ফেরত)
  function deletePurchase(id) {
    const entry = purchases.find((p) => p.id === id);
    if (!entry) return { ok: false, message: "ক্রয় এন্ট্রি পাওয়া যায়নি।" };
    const prod = products.find((p) => p.id === String(entry.productId)) ||
      products.find((p) => p.name === entry.productName);
    const due = dues.find((d) => d.refId === id && d.direction === "payable");
    if (due && toNumber(due.paid, 2) > 0) {
      return { ok: false, message: "এই ক্রয়ের বাকি থেকে টাকা পরিশোধ হয়ে গেছে, তাই মোছা যাবে না।" };
    }
    if (prod && prod.stock < entry.qty) {
      return { ok: false, message: "স্টকে আছে " + formatQty(prod.stock) + ", কিন্তু এই ক্রয়ে ছিল " + formatQty(entry.qty) + "। কিছু মাল বিক্রি বা ব্যবহার হয়ে গেছে।" };
    }

    purchases = purchases.filter((p) => p.id !== id);
    dues = dues.filter((d) => d !== due);
    let costNote = "";
    if (prod) {
      prod.stock = toNumber(prod.stock - entry.qty, 3);
      const other = purchases.find((p) => String(p.productId) === prod.id && p.unitCost > 0);
      const oldCost = other ? other.unitCost : toNumber(entry.prevCost, 2);
      if (oldCost > 0) prod.costPrice = oldCost;
      else costNote = " পণ্যের কেনা দাম আগের মতো রয়ে গেছে, পণ্য পেজে ঠিক করুন।";
    }
    saveAccountsState();
    return { ok: true, message: "ক্রয় মোছা হয়েছে: " + entry.productName + "।" + costNote };
  }

  function resolveProductFromInput(inputVal) {
    const raw = String(inputVal || "").trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();

    let found = products.find((p) => {
      const label = (p.name + " (স্টক: " + formatQty(p.stock) + ")").toLowerCase();
      return label === lower || p.name.toLowerCase() === lower || p.sku.toLowerCase() === lower;
    });
    if (found) return found;

    const stripped = raw.replace(/\s*\(স্টক:.*\)$/, "").trim().toLowerCase();
    // আধা নাম লিখলে শুধু একটাই পণ্য মিললে সেটা ধরা হবে
    const matches = products.filter((p) => p.name.toLowerCase().includes(stripped) || p.sku.toLowerCase().includes(stripped));
    return stripped && matches.length === 1 ? matches[0] : null;
  }

  function renderMount(mountId, html) {
    const el = $(mountId);
    if (el) el.innerHTML = html;
  }

  function updateKPIs() {
    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const sum = computeSummary(bounds);

    const kpis = document.querySelectorAll(".kpi-card .kpi-val");
    if (kpis.length >= 4) {
      kpis[0].textContent = formatBDT(sum.totalPurchase);
      kpis[1].textContent = formatBDT(sum.totalSales);
      kpis[2].textContent = formatBDT(sum.totalExpense);
      kpis[3].textContent = formatBDT(sum.netProfitLoss);
      kpis[3].classList.toggle("pos-val", sum.netProfitLoss > 0);
      kpis[3].classList.toggle("neg-val", sum.netProfitLoss < 0);
    }
  }

  // ===== পেজ সাজানো: আলাদা ট্যাব, পুরো চওড়া, ফর্ম বামে ও তালিকা ডানে =====
  const LAYOUT_TABS = [
    ["buy", "ক্রয় ও স্টক"],
    ["expense", "খরচ"],
    ["customer", "গ্রাহকের বাকি"],
    ["supplier", "সাপ্লায়ার বাকি"],
    ["loan", "ধার ও অগ্রিম"],
    ["cash", "ক্যাশ বাক্স"],
    ["pnl", "লাভ-ক্ষতি"]
  ];
  let layoutTab = "buy";

  function showLayoutTab(key) {
    layoutTab = key;
    document.querySelectorAll(".acct-tab").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tab") === key));
    if (key === "cash") renderCashMount();
    document.querySelectorAll(".accounts-grid > .acc-card").forEach((c) => { c.style.display = c.getAttribute("data-tab") === key ? "" : "none"; });
  }

  function organizeLayout() {
    const grid = document.querySelector(".accounts-grid");
    if (!grid || document.querySelector(".acct-tabs")) return;

    const style = document.createElement("style");
    style.textContent =
      ".page-container{max-width:1560px}" +
      ".accounts-grid{display:block}" +
      ".acct-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;border-bottom:2px solid #e2e8f0}" +
      ".acct-tab{padding:9px 16px;border:none;background:none;font-family:inherit;font-weight:700;color:#475569;cursor:pointer;border-bottom:3px solid transparent;margin-bottom:-2px}" +
      ".acct-tab.active{color:#0f766e;border-bottom-color:#0f766e}" +
      ".acct-two{display:grid;grid-template-columns:minmax(320px,440px) minmax(0,1fr);gap:14px;align-items:stretch}" +
      ".acct-row+.acct-row{margin-top:14px}" +
      ".acct-box{min-width:0;display:flex;flex-direction:column;gap:10px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:14px}" +
      ".acct-box>*{flex-shrink:0;margin:0!important}" +
      ".acct-box>.acct-title{font-size:1.05rem;line-height:1.5;padding-bottom:8px;border-bottom:1px solid #e2e8f0}" +
      ".acct-box>.acc-subhead:not(.acct-title){margin-top:8px!important}" +
      ".accounts-grid>.acc-card[data-tab]:not([data-tab=pnl]){background:none;border:none;padding:0}" +
      ".accounts-grid>.acc-card[data-tab]:not([data-tab=pnl])>.acc-card-head{display:none}" +
      "#panel-accounts .acc-table-wrap{max-height:60vh}" +
      "@media (max-width:900px){.acct-two{grid-template-columns:minmax(0,1fr)}}";
    document.head.appendChild(style);

    const cardOf = (mountId) => $(mountId) && $(mountId).closest(".acc-card");
    const tag = (card, key, title) => {
      if (!card) return;
      card.setAttribute("data-tab", key);
      const h = card.querySelector(".acc-card-head h2");
      if (h && title) h.textContent = title;
    };
    tag(cardOf("purchase-mount"), "buy", "ক্রয় ও বাল্ক প্যাকেট স্টক");
    tag(cardOf("expense-mount"), "expense", "খরচ");
    tag(cardOf("due-mount"), "customer", "গ্রাহকের বাকি ও হোম ডেলিভারি");
    tag(cardOf("pnl-mount"), "pnl", "লাভ-ক্ষতির হিসাব");

    const nav = document.createElement("div");
    nav.className = "acct-tabs no-print";
    nav.innerHTML = LAYOUT_TABS.map(([k, label]) => '<button type="button" class="acct-tab" data-tab="' + k + '">' + label + "</button>").join("");
    nav.addEventListener("click", (e) => {
      const b = e.target.closest(".acct-tab");
      if (b) showLayoutTab(b.getAttribute("data-tab"));
    });
    grid.parentNode.insertBefore(nav, grid);
  }

  // প্রতিটি সারিতে পাশাপাশি দুটো সমান উচ্চতার বক্স; উপাদান সরানো হয় শুধু, তাই বাটনগুলো আগের মতোই কাজ করে
  // rows: [[বামের শিরোনাম, উপাদান], [ডানের শিরোনাম, উপাদান]]
  function twoColumns(host, rows) {
    if (!host) return;
    const built = rows.map((boxes) => {
      const row = document.createElement("div");
      row.className = "acct-row acct-two";
      boxes.forEach(([title, list]) => {
        const box = document.createElement("div");
        box.className = "acct-box";
        const head = document.createElement("h3");
        head.className = "acct-title";
        head.textContent = title;
        box.appendChild(head);
        list.forEach((el) => { if (el) box.appendChild(el); });
        row.appendChild(box);
      });
      return row;
    });
    built.forEach((row) => host.appendChild(row));
  }

  // ===== ধার ও অগ্রিম =====
  // খরচ বা বিক্রি নয়: দেওয়া টাকা ফেরত আসবে, তাই লাভ-ক্ষতিতে ধরা হয় না
  const LOAN_KEY = "ts_loans_v1";
  const LOAN_TYPES = ["ধার", "বেতন অগ্রিম", "অন্য অগ্রিম"];
  const LOAN_CUTS = ["বেতন থেকে কাটা", "ভাড়া থেকে কাটা"];
  let loanOpenKey = ""; // যার ফেরত ফর্ম খোলা

  const readLoans = () => readJSON(LOAN_KEY, []) || [];
  const writeLoans = (list) => localStorage.setItem(LOAN_KEY, JSON.stringify(list));
  const loanReturned = (l) => (l.returns || []).reduce((t, r) => t + toNumber(r.amount, 2), 0);
  const loanLeft = (l) => Math.max(0, toNumber(l.amount, 2) - loanReturned(l));
  const userName = () => (typeof currentUserName === "function" ? currentUserName() : "");

  function loanPeople(list) {
    const map = new Map();
    list.forEach((l) => {
      const left = loanLeft(l);
      if (left <= 0) return;
      const key = supKeyOf(l.person);
      const row = map.get(key) || { key: key, name: l.person, left: 0, since: l.date };
      row.left += left;
      if (l.date < row.since) row.since = l.date;
      map.set(key, row);
    });
    return Array.from(map.values()).sort((a, b) => b.left - a.left);
  }

  function renderLoanMount() {
    let card = $("loan-card");
    if (!card) {
      const grid = document.querySelector(".accounts-grid");
      if (!grid) return;
      card = document.createElement("article");
      card.className = "acc-card";
      card.id = "loan-card";
      card.setAttribute("data-tab", "loan");
      card.style.display = layoutTab === "loan" ? "" : "none";
      grid.appendChild(card);
    }

    const list = readLoans();
    const people = loanPeople(list);
    const open = people.find((p) => p.key === loanOpenKey);
    const options = (arr) => arr.map((m) => '<option value="' + escapeHtml(m) + '">' + escapeHtml(m) + "</option>").join("");
    const names = Array.from(new Set(list.map((l) => l.person)));

    const rows = people.map((p) =>
      "<tr><td><b>" + escapeHtml(p.name) + '</b><div class="muted-sub">' + escapeHtml(p.since) + " থেকে</div></td>" +
      '<td class="neg-val"><b>' + formatMoney(p.left) + "</b></td>" +
      '<td><button type="button" class="btn-sm loan-open" data-key="' + escapeHtml(p.key) + '">ফেরত নিন</button></td></tr>'
    ).join("") || '<tr><td colspan="3" class="empty-cell">কারো কাছে কোনো পাওনা নেই</td></tr>';

    const history = [];
    const batches = new Map();
    list.forEach((l) => {
      history.push({ date: l.date, name: l.person, kind: l.type, amount: l.amount, how: l.method, note: l.note, by: l.by, id: l.id, batch: "" });
      (l.returns || []).forEach((r) => {
        if (batches.has(r.batch)) { batches.get(r.batch).amount += r.amount; return; }
        const row = { date: r.date, name: l.person, kind: "ফেরত", amount: r.amount, how: r.how, note: r.note, by: r.by, id: "", batch: r.batch };
        batches.set(r.batch, row);
        history.push(row);
      });
    });
    history.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const historyRows = history.slice(0, 50).map((h) =>
      "<tr><td>" + escapeHtml(h.date) + "</td>" +
      "<td><b>" + escapeHtml(h.name) + '</b><div class="muted-sub">' + escapeHtml([h.note, h.by].filter(Boolean).join(" • ")) + "</div></td>" +
      "<td>" + escapeHtml(h.kind) + '<div class="muted-sub">' + escapeHtml(h.how) + "</div></td>" +
      '<td class="' + (h.batch ? "pos-val" : "neg-val") + '">' + formatMoney(h.amount) + "</td>" +
      '<td><button type="button" class="btn-sm outline loan-del" data-id="' + escapeHtml(h.id) + '" data-batch="' + escapeHtml(h.batch) + '">মুছুন</button></td></tr>'
    ).join("") || '<tr><td colspan="5" class="empty-cell">কোনো এন্ট্রি নেই</td></tr>';

    card.innerHTML =
      '<form id="loan-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="loan-date">তারিখ</label><input id="loan-date" type="date" value="' + todayISO() + '" required /></div>' +
        '<div class="acc-field"><label for="loan-type">ধরন</label><select id="loan-type">' + options(LOAN_TYPES) + "</select></div>" +
        '<div class="acc-field"><label for="loan-person">নাম</label><input id="loan-person" list="loan-names" type="text" autocomplete="off" required /><datalist id="loan-names">' + options(names) + "</datalist></div>" +
        '<div class="acc-field"><label for="loan-amt">টাকা (৳)</label><input id="loan-amt" type="text" inputmode="decimal" required /></div>' +
        '<div class="acc-field"><label for="loan-method">কীভাবে দিলেন</label><select id="loan-method">' + options(SETTLE_METHODS) + "</select></div>" +
        '<div class="acc-field"><label for="loan-note">বিবরণ</label><input id="loan-note" type="text" placeholder="ঐচ্ছিক" /></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">সেভ করুন</button></div>' +
      "</form>" +
      '<div class="loan-total"><b>মোট পাওনা: ' + formatMoney(people.reduce((t, p) => t + p.left, 0)) + "</b></div>" +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>নাম</th><th>পাওনা</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      (!open ? "" :
        '<form id="loan-ret-form" class="acc-form-grid">' +
          '<div class="acc-field acc-span-full"><b>' + escapeHtml(open.name) + "</b> — পাওনা " + formatMoney(open.left) + "</div>" +
          '<div class="acc-field"><label for="ret-date">তারিখ</label><input id="ret-date" type="date" value="' + todayISO() + '" required /></div>' +
          '<div class="acc-field"><label for="ret-amt">টাকা (৳)</label><input id="ret-amt" type="text" inputmode="decimal" placeholder="' + open.left + '" required /></div>' +
          '<div class="acc-field"><label for="ret-how">কীভাবে ফেরত</label><select id="ret-how">' + options(SETTLE_METHODS.concat(LOAN_CUTS)) + "</select></div>" +
          '<div class="acc-field"><label for="ret-note">বিবরণ</label><input id="ret-note" type="text" placeholder="ঐচ্ছিক" /></div>' +
          '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">ফেরত সেভ করুন</button> <button type="button" class="btn-sm outline" id="ret-close">বন্ধ করুন</button></div>' +
        "</form>") +
      '<div id="loan-msg" class="inline-msg"></div>' +
      '<h3 class="acc-subhead">দেওয়া ও ফেরতের হিসাব</h3>' +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>তারিখ</th><th>নাম</th><th>ধরন</th><th>টাকা</th><th></th></tr></thead><tbody>' + historyRows + "</tbody></table></div>";

    const kids = Array.from(card.children);
    twoColumns(card, [[["নতুন ধার / অগ্রিম", kids.slice(0, 1)], ["কার কাছে কত পাবো", kids.slice(1)]]]);

    const say = (text, ok) => {
      const el = $("loan-msg");
      if (el) { el.textContent = text; el.style.color = ok ? "var(--gr)" : "var(--rd)"; }
    };

    $("loan-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const person = $("loan-person").value.trim();
      const amount = Math.round(toNumber($("loan-amt").value, 2));
      if (!person || amount <= 0) return say("নাম ও সঠিক টাকা লিখুন।");
      const all = readLoans();
      all.unshift({ id: "LOAN-" + Date.now(), date: $("loan-date").value, type: $("loan-type").value, person: person, amount: amount, method: $("loan-method").value, note: $("loan-note").value.trim(), by: userName(), returns: [] });
      writeLoans(all);
      renderLoanMount();
      $("loan-msg").textContent = "সেভ হয়েছে: " + person + " " + formatMoney(amount);
      $("loan-msg").style.color = "var(--gr)";
    });

    card.querySelectorAll(".loan-open").forEach((b) => b.addEventListener("click", () => {
      loanOpenKey = b.getAttribute("data-key");
      renderLoanMount();
      $("ret-amt")?.focus();
    }));
    $("ret-close")?.addEventListener("click", () => { loanOpenKey = ""; renderLoanMount(); });

    // ফেরতের টাকা সবচেয়ে পুরোনো ধার থেকে আগে কাটে
    $("loan-ret-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const amount = Math.round(toNumber($("ret-amt").value, 2));
      if (amount <= 0) return say("সঠিক টাকা লিখুন।");
      if (amount > open.left) return say("পাওনার চেয়ে বেশি হয়ে যাচ্ছে (পাওনা " + formatMoney(open.left) + ")।");
      const how = $("ret-how").value;
      const cashCut = LOAN_CUTS.includes(how) && window.confirm("বাকি বেতন/ভাড়া কি ক্যাশ বাক্স থেকে দিচ্ছেন?\n\nOK = ক্যাশে, Cancel = ব্যাংক/বিকাশে");
      const all = readLoans();
      const batch = "RET-" + Date.now();
      let rest = amount;
      all.filter((l) => supKeyOf(l.person) === loanOpenKey && loanLeft(l) > 0)
        .reverse()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .forEach((l) => {
          if (rest <= 0) return;
          const cut = Math.min(loanLeft(l), rest);
          rest -= cut;
          (l.returns = l.returns || []).push({ batch: batch, date: $("ret-date").value, amount: cut, how: how, cashCut: cashCut, note: $("ret-note").value.trim(), by: userName() });
        });
      writeLoans(all);
      loanOpenKey = "";
      renderLoanMount();
      if (LOAN_CUTS.includes(how)) window.alert("মনে রাখবেন: খরচ ট্যাবে পুরো বেতন বা ভাড়া লিখুন (কেটে রাখা টাকাসহ)।");
    });

    card.querySelectorAll(".loan-del").forEach((b) => b.addEventListener("click", () => {
      const id = b.getAttribute("data-id");
      const batch = b.getAttribute("data-batch");
      let all = readLoans();
      if (id && all.some((l) => l.id === id && (l.returns || []).length)) return say("আগে এই ধারের ফেরত এন্ট্রি মুছুন।");
      if (!window.confirm("এই এন্ট্রি মুছবেন?")) return;
      if (id) all = all.filter((l) => l.id !== id);
      else all.forEach((l) => { l.returns = (l.returns || []).filter((r) => r.batch !== batch); });
      writeLoans(all);
      renderLoanMount();
    }));
  }

  // ===== ক্যাশ বাক্স =====
  // দিন শেষে বাক্সে যত টাকা থাকার কথা, তা গোনা টাকার সাথে মেলানো। শুধু "ক্যাশ" লেনদেন ধরা হয়।
  const CASH_KEY = "ts_cashbox_v1";
  const CASH_MOVES = ["ব্যাংকে জমা", "মালিক নিলেন", "অন্য কারণে বের", "বাক্সে টাকা যোগ"];
  const CASH = "ক্যাশ";
  let cashDate = "";

  function readCash() {
    const v = readJSON(CASH_KEY, null) || {};
    return { start: v.start || null, days: v.days || {}, moves: v.moves || [] };
  }
  const writeCash = (v) => localStorage.setItem(CASH_KEY, JSON.stringify(v));
  const cashOf = (splits) => normalizeSplitsArray(splits).filter((s) => s.method === CASH).reduce((t, s) => t + s.amount, 0);
  const paymentSplitsOf = (p) => (Array.isArray(p.splits) && p.splits.length ? p.splits : [{ method: p.method, amount: p.amount }]);
  const nextDay = (iso) => new Date(Date.parse(iso + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);

  // বিক্রির সময় হাতে আসা ক্যাশ। পরে আদায় হওয়া টাকা বিক্রির রেকর্ডেও যোগ হয়, তাই এখানে বাদ দেওয়া হয়
  function cashAtSale(s) {
    const id = String(s.id || s.invoiceId || s.receiptNo || "");
    let laterCash = 0;
    let laterAll = 0;
    dues.forEach((d) => {
      if (!id || String(d.saleId || "") !== id) return;
      (d.payments || []).forEach((p) => {
        laterAll += toNumber(p.amount, 2);
        laterCash += cashOf(paymentSplitsOf(p));
      });
    });
    const splits = getSaleEffectiveSplits(s);
    const total = toNumber(s.total ?? s.amount ?? 0, 2);
    const paid = Math.max(0, toNumber(s.paidAmount ?? s.paid ?? total, 2) - laterAll);
    const cash = Math.max(0, cashOf(splits) - laterCash);
    const other = Math.max(0, splits.reduce((t, x) => t + toNumber(x.amount, 2), 0) - laterAll - cash);
    return Math.min(cash, Math.max(0, paid - other));
  }

  // তারিখ অনুযায়ী ক্যাশের আসা-যাওয়া
  function cashFlows(box) {
    const days = new Map();
    const add = (date, label, amount) => {
      if (!date || !amount) return;
      const day = days.get(date) || new Map();
      day.set(label, (day.get(label) || 0) + amount);
      days.set(date, day);
    };
    sales.forEach((s) => add(s.date, "ক্যাশ বিক্রি", cashAtSale(s)));
    dues.forEach((d) => (d.payments || []).forEach((p) => {
      const amt = cashOf(paymentSplitsOf(p));
      if (d.direction === "payable") add(p.date, "সাপ্লায়ার পরিশোধ", -amt);
      else add(p.date, "গ্রাহকের বাকি আদায়", amt);
    }));
    purchases.forEach((p) => {
      if (normalizePaymentLabel(p.paymentMethod) === CASH) add(p.date, "নগদ ক্রয়", -toNumber(p.paidAmount, 2));
    });
    expenses.forEach((x) => {
      if (normalizePaymentLabel(x.paymentMethod) === CASH) add(x.date, "খরচ", -toNumber(x.amount, 2));
    });
    readLoans().forEach((l) => {
      if (l.method === CASH) add(l.date, "ধার / অগ্রিম দেওয়া", -toNumber(l.amount, 2));
      (l.returns || []).forEach((r) => {
        if (r.how === CASH) add(r.date, "ধার ফেরত", toNumber(r.amount, 2));
        else if (r.cashCut) add(r.date, "বেতন/ভাড়া থেকে কাটা", toNumber(r.amount, 2));
      });
    });
    box.moves.forEach((m) => add(m.date, m.type, (m.type === "বাক্সে টাকা যোগ" ? 1 : -1) * toNumber(m.amount, 2)));
    return days;
  }

  const netOf = (flows, date) => Array.from((flows.get(date) || new Map()).values()).reduce((t, v) => t + v, 0);

  // দিনের শুরুর টাকা: আগের শেষ গোনা টাকা (না থাকলে শুরুর টাকা), তার পরের দিনগুলোর লেনদেন সহ
  function openingFor(box, flows, date) {
    const counted = Object.keys(box.days).filter((d) => d < date && d >= box.start.date).sort();
    const last = counted[counted.length - 1];
    let amount = last ? box.days[last].counted : box.start.amount;
    for (let d = last ? nextDay(last) : box.start.date; d < date; d = nextDay(d)) amount += netOf(flows, d);
    return amount;
  }

  const signed = (v) => (v < 0 ? "− " : "+ ") + formatMoney(Math.abs(v));
  const diffText = (v) => (Math.round(v) === 0 ? "মিলেছে ✓" : v < 0 ? "কম " + formatMoney(-v) : "বেশি " + formatMoney(v));

  function renderCashMount() {
    let card = $("cash-card");
    if (!card) {
      const grid = document.querySelector(".accounts-grid");
      if (!grid) return;
      card = document.createElement("article");
      card.className = "acc-card";
      card.id = "cash-card";
      card.setAttribute("data-tab", "cash");
      card.style.display = layoutTab === "cash" ? "" : "none";
      grid.appendChild(card);
    }
    const box = readCash();
    card.innerHTML = "";

    // প্রথমবার: শুরুর টাকা
    if (!box.start) {
      card.innerHTML =
        '<form id="cash-start-form" class="acc-form-grid">' +
          '<div class="acc-field"><label for="cash-start-date">কোন তারিখ থেকে হিসাব শুরু</label><input id="cash-start-date" type="date" value="' + todayISO() + '" required /></div>' +
          '<div class="acc-field"><label for="cash-start-amt">ওই দিন সকালে বাক্সে কত ছিল (৳)</label><input id="cash-start-amt" type="text" inputmode="decimal" placeholder="10000" required /></div>' +
          '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">হিসাব শুরু করুন</button></div>' +
        "</form>";
      twoColumns(card, [[["ক্যাশ বাক্স শুরু করুন", Array.from(card.children)], ["নিয়ম", [Object.assign(document.createElement("div"), { textContent: "বিক্রি শুরুর আগে বাক্সে যত টাকা আছে, সেটা একবারই লিখবেন। পরের দিনগুলোতে আগের দিনের গোনা টাকা নিজে থেকে শুরুর টাকা হবে।" })]]]]);
      $("cash-start-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const raw = $("cash-start-amt").value.trim();
        const amount = Math.round(toNumber(raw, 2));
        if (!raw || amount < 0) return window.alert("সঠিক টাকা লিখুন।");
        writeCash({ start: { date: $("cash-start-date").value, amount: amount, by: userName() }, days: box.days, moves: box.moves });
        renderCashMount();
      });
      return;
    }

    const date = cashDate && cashDate >= box.start.date ? cashDate : (todayISO() > box.start.date ? todayISO() : box.start.date);
    const flows = cashFlows(box);
    const opening = openingFor(box, flows, date);
    const expected = opening + netOf(flows, date);
    const saved = box.days[date];
    const row = (label, value, bold) => "<tr" + (bold ? ' style="font-weight:700"' : "") + "><td>" + escapeHtml(label) + '</td><td style="text-align:right">' + value + "</td></tr>";
    const flowRows = Array.from((flows.get(date) || new Map()).entries()).map(([label, v]) => row(label, signed(v))).join("");

    const history = Object.keys(box.days).sort().reverse().slice(0, 31).map((d) => {
      const rec = box.days[d];
      const now = openingFor(box, flows, d) + netOf(flows, d);
      const diff = rec.counted - now;
      return "<tr><td>" + escapeHtml(d) + '<div class="muted-sub">' + escapeHtml([rec.by, rec.note].filter(Boolean).join(" • ")) + "</div></td>" +
        "<td>" + formatMoney(now) + (Math.round(now) !== Math.round(rec.expected) ? '<div class="muted-sub">মেলানোর সময় ছিল ' + formatMoney(rec.expected) + "</div>" : "") + "</td>" +
        "<td>" + formatMoney(rec.counted) + "</td>" +
        '<td class="' + (Math.round(diff) === 0 ? "pos-val" : "neg-val") + '">' + diffText(diff) + "</td></tr>";
    }).join("") || '<tr><td colspan="4" class="empty-cell">এখনো কোনো দিন মেলানো হয়নি</td></tr>';

    const moveRows = box.moves.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 30).map((m) =>
      "<tr><td>" + escapeHtml(m.date) + "</td><td><b>" + escapeHtml(m.type) + '</b><div class="muted-sub">' + escapeHtml([m.note, m.by].filter(Boolean).join(" • ")) + "</div></td>" +
      "<td>" + formatMoney(m.amount) + '</td><td><button type="button" class="btn-sm outline cash-del" data-id="' + escapeHtml(m.id) + '">মুছুন</button></td></tr>'
    ).join("") || '<tr><td colspan="4" class="empty-cell">কোনো এন্ট্রি নেই</td></tr>';

    const host = document.createElement("div");
    host.innerHTML =
      '<div id="cash-day">' +
        '<div class="acc-field"><label for="cash-date">তারিখ</label><input id="cash-date" type="date" min="' + box.start.date + '" value="' + date + '" /></div>' +
        '<table class="acc-table"><tbody>' + row("শুরুর টাকা", formatMoney(opening)) + flowRows + row("বাক্সে থাকার কথা", formatMoney(expected), true) + "</tbody></table>" +
      "</div>" +
      '<form id="cash-close-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="cash-counted">গুনে পেলাম (৳)</label><input id="cash-counted" type="text" inputmode="decimal" value="' + (saved ? saved.counted : "") + '" required /></div>' +
        '<div class="acc-field"><label for="cash-note">নোট (ঐচ্ছিক)</label><input id="cash-note" type="text" value="' + escapeHtml(saved ? saved.note : "") + '" /></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">হিসাব মেলান ও সেভ করুন</button></div>' +
      "</form>" +
      '<div id="cash-result" style="font-weight:700">' + (saved ? diffText(saved.counted - expected) : "") + "</div>" +
      '<div class="muted-sub">শুরু: ' + escapeHtml(box.start.date) + ", " + formatMoney(box.start.amount) + ' <button type="button" class="btn-sm outline" id="cash-restart">শুরুর হিসাব বদলান</button></div>' +
      '<div class="acc-table-wrap" id="cash-history"><table class="acc-table"><thead><tr><th>তারিখ</th><th>থাকার কথা</th><th>গোনা</th><th>ফলাফল</th></tr></thead><tbody>' + history + "</tbody></table></div>" +
      '<form id="cash-move-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="move-date">তারিখ</label><input id="move-date" type="date" value="' + date + '" required /></div>' +
        '<div class="acc-field"><label for="move-type">ধরন</label><select id="move-type">' + CASH_MOVES.map((m) => "<option>" + m + "</option>").join("") + "</select></div>" +
        '<div class="acc-field"><label for="move-amt">টাকা (৳)</label><input id="move-amt" type="text" inputmode="decimal" required /></div>' +
        '<div class="acc-field"><label for="move-note">বিবরণ</label><input id="move-note" type="text" placeholder="ঐচ্ছিক" /></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">সেভ করুন</button></div>' +
      "</form>" +
      '<div class="acc-table-wrap" id="cash-moves"><table class="acc-table"><thead><tr><th>তারিখ</th><th>ধরন</th><th>টাকা</th><th></th></tr></thead><tbody>' + moveRows + "</tbody></table></div>";
    const pick = (sel) => host.querySelector(sel);
    const restart = pick("#cash-restart").parentNode;
    twoColumns(card, [
      [["দিনের হিসাব", [pick("#cash-day"), pick("#cash-close-form"), pick("#cash-result"), restart]], ["মেলানো দিনের তালিকা", [pick("#cash-history")]]],
      [["জমা / উত্তোলন", [pick("#cash-move-form")]], ["জমা ও উত্তোলনের তালিকা", [pick("#cash-moves")]]]
    ]);

    $("cash-date").addEventListener("change", (e) => { cashDate = e.target.value; renderCashMount(); });
    $("cash-close-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const counted = Math.round(toNumber($("cash-counted").value, 2));
      if (counted < 0) return window.alert("সঠিক টাকা লিখুন।");
      const v = readCash();
      v.days[date] = { counted: counted, expected: Math.round(expected), note: $("cash-note").value.trim(), by: userName() };
      writeCash(v);
      renderCashMount();
    });
    $("cash-move-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const amount = Math.round(toNumber($("move-amt").value, 2));
      if (amount <= 0) return window.alert("সঠিক টাকা লিখুন।");
      const v = readCash();
      v.moves.push({ id: "MOVE-" + Date.now(), date: $("move-date").value, type: $("move-type").value, amount: amount, note: $("move-note").value.trim(), by: userName() });
      writeCash(v);
      renderCashMount();
    });
    card.querySelectorAll(".cash-del").forEach((b) => b.addEventListener("click", () => {
      if (!window.confirm("এই এন্ট্রি মুছবেন?")) return;
      const v = readCash();
      v.moves = v.moves.filter((m) => m.id !== b.getAttribute("data-id"));
      writeCash(v);
      renderCashMount();
    }));
    $("cash-restart").addEventListener("click", () => {
      if (!window.confirm("শুরুর তারিখ ও টাকা নতুন করে দেবেন? আগের মেলানো দিনগুলোর রেকর্ড মুছে যাবে।")) return;
      writeCash({ start: null, days: {}, moves: readCash().moves });
      cashDate = "";
      renderCashMount();
    });
  }

  // ===== সাপ্লায়ার বাকি ও পেমেন্ট =====
  const supReport = { from: "", to: "", name: "" };
  let supPayKey = ""; // যে সাপ্লায়ারের পরিশোধ ফর্ম খোলা

  const supKeyOf = (name) => String(name || "").trim().toLowerCase();

  // ক্রয়ের বর্তমান অবস্থা: পরে পরিশোধ করা টাকাও ধরা হয়
  function purchaseStatusCell(p) {
    const due = dues.find((d) => d.refId === p.id && d.direction === "payable");
    const left = due ? toNumber(due.balance, 2) : toNumber(p.dueAmount, 2);
    if (left <= 0) return '<td class="pos-val">পেইড</td>';
    const paidSome = toNumber(p.paidAmount, 2) > 0 || (due && toNumber(due.paid, 2) > 0);
    return '<td class="neg-val">' + (paidSome ? "আংশিক • " : "") + "বাকি " + formatMoney(left) + "</td>";
  }

  function supplierBalances() {
    const map = new Map();
    dues.forEach((d) => {
      if (d.direction !== "payable" || !(toNumber(d.balance, 2) > 0)) return;
      const key = supKeyOf(d.partyName);
      const row = map.get(key) || { key: key, name: d.partyName, total: 0, count: 0, oldest: d.date };
      row.total += toNumber(d.balance, 2);
      row.count += 1;
      if (d.date < row.oldest) row.oldest = d.date;
      map.set(key, row);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }

  // পুরোনো বাকি থেকে আগে কাটে
  function paySupplier(key, opts) {
    const open = dues
      .filter((d) => d.direction === "payable" && toNumber(d.balance, 2) > 0 && supKeyOf(d.partyName) === key)
      .reverse()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const total = open.reduce((t, d) => t + toNumber(d.balance, 2), 0);
    const amount = Math.round(toNumber(opts.amount, 2));
    if (!open.length) return { ok: false, message: "এই সাপ্লায়ারের কোনো বাকি নেই।" };
    if (amount <= 0) return { ok: false, message: "সঠিক টাকা লিখুন।" };
    if (amount > total) return { ok: false, message: "বাকির চেয়ে বেশি দেওয়া যাবে না (বাকি " + formatMoney(total) + ")।" };

    const batch = "PAY-" + Date.now();
    const method = normalizePaymentLabel(opts.method);
    const date = opts.date || todayISO();
    let left = amount;
    open.forEach((d) => {
      if (left <= 0) return;
      const cut = Math.min(toNumber(d.balance, 2), left);
      left -= cut;
      d.paid = Math.round(toNumber(d.paid, 2) + cut);
      d.balance = Math.max(0, Math.round(d.amount - d.paid));
      d.status = d.balance <= 0 ? "paid" : "partial";
      d.paymentMethod = method;
      d.settledAt = date;
      if (!Array.isArray(d.payments)) d.payments = [];
      d.payments.push({
        batch: batch,
        date: date,
        amount: cut,
        method: method,
        splits: [{ method: method, amount: cut }],
        ref: String(opts.ref || "").trim(),
        by: typeof currentUserName === "function" ? currentUserName() : ""
      });
    });
    saveAccountsState();
    return { ok: true, amount: amount, method: method };
  }

  // ভুল পরিশোধ বাতিল: টাকা আবার বাকিতে ফেরে
  function cancelSupplierPayment(batch) {
    dues.forEach((d) => {
      if (!Array.isArray(d.payments)) return;
      const mine = d.payments.filter((p) => p.batch === batch);
      if (!mine.length) return;
      d.payments = d.payments.filter((p) => p.batch !== batch);
      d.paid = Math.max(0, Math.round(toNumber(d.paid, 2) - mine.reduce((t, p) => t + p.amount, 0)));
      d.balance = Math.max(0, Math.round(d.amount - d.paid));
      d.status = d.balance <= 0 ? "paid" : d.paid > 0 ? "partial" : "due";
      const last = d.payments[d.payments.length - 1];
      d.paymentMethod = last ? last.method : "বাকি";
      if (!last) delete d.settledAt;
    });
    saveAccountsState();
  }

  function supplierPaymentRows() {
    const rows = [];
    const batches = new Map();
    purchases.forEach((p) => {
      if (!(toNumber(p.paidAmount, 2) > 0)) return;
      rows.push({ date: p.date, name: p.supplierName, amount: toNumber(p.paidAmount, 2), method: p.paymentMethod || "মাধ্যম লেখা নেই", ref: p.paymentRef || "", by: p.paidBy || "", note: "ক্রয়ের সময় • " + p.productName, batch: "" });
    });
    dues.forEach((d) => {
      if (d.direction !== "payable" || !Array.isArray(d.payments)) return;
      d.payments.forEach((p) => {
        const splits = Array.isArray(p.splits) && p.splits.length ? p.splits : [{ method: p.method, amount: p.amount }];
        splits.forEach((sp) => {
          const id = p.batch ? p.batch + "|" + sp.method : "";
          if (id && batches.has(id)) { batches.get(id).amount += toNumber(sp.amount, 2); return; }
          const row = { date: p.date, name: d.partyName, amount: toNumber(sp.amount, 2), method: sp.method, ref: p.ref || "", by: p.by || "", note: "বাকি পরিশোধ", batch: p.batch || "" };
          if (id) batches.set(id, row);
          rows.push(row);
        });
      });
    });
    return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function renderSupplierMount() {
    let card = $("supplier-pay-card");
    if (!card) {
      const dueCard = $("due-mount") && $("due-mount").closest(".acc-card");
      if (!dueCard) return;
      card = document.createElement("article");
      card.className = "acc-card";
      card.id = "supplier-pay-card";
      card.setAttribute("data-tab", "supplier");
      card.style.display = layoutTab === "supplier" ? "" : "none";
      dueCard.parentNode.insertBefore(card, dueCard);
    }
    if (!supReport.from) {
      supReport.to = todayISO();
      supReport.from = supReport.to.slice(0, 8) + "01";
    }

    const balances = supplierBalances();
    const grand = balances.reduce((t, r) => t + r.total, 0);
    const open = balances.find((r) => r.key === supPayKey);

    const balRows = balances.map((r) =>
      "<tr><td><b>" + escapeHtml(r.name) + '</b><div class="muted-sub">' + r.count + "টি বাকি • পুরোনো " + escapeHtml(r.oldest) + "</div></td>" +
      '<td class="neg-val"><b>' + formatMoney(r.total) + "</b></td>" +
      '<td><button type="button" class="btn-sm sup-pay-open" data-key="' + escapeHtml(r.key) + '">পরিশোধ</button></td></tr>'
    ).join("") || '<tr><td colspan="3" class="empty-cell">কোনো সাপ্লায়ারের বাকি নেই</td></tr>';

    const methodOptions = SETTLE_METHODS.map((m) => '<option value="' + escapeHtml(m) + '">' + escapeHtml(m) + "</option>").join("");
    const payForm = !open ? "" :
      '<form id="sup-pay-form" class="acc-form-grid" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;margin:10px 0;">' +
        '<div class="acc-field acc-span-full"><b>' + escapeHtml(open.name) + "</b> — মোট বাকি " + formatMoney(open.total) + "</div>" +
        '<div class="acc-field"><label for="sup-pay-date">তারিখ</label><input id="sup-pay-date" type="date" value="' + todayISO() + '" required /></div>' +
        '<div class="acc-field"><label for="sup-pay-amt">টাকা (৳)</label><input id="sup-pay-amt" type="text" inputmode="decimal" placeholder="' + open.total + '" required /></div>' +
        '<div class="acc-field"><label for="sup-pay-method">মাধ্যম</label><select id="sup-pay-method">' + methodOptions + "</select></div>" +
        '<div class="acc-field"><label for="sup-pay-ref">রেফারেন্স (ঐচ্ছিক)</label><input id="sup-pay-ref" type="text" placeholder="চেক নং / ট্রানজেকশন আইডি / কার হাতে" /></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">পরিশোধ সেভ করুন</button> <button type="button" class="btn-sm outline" id="sup-pay-close">বন্ধ করুন</button></div>' +
      "</form>";

    const all = supplierPaymentRows();
    const names = Array.from(new Set(all.map((r) => r.name))).sort();
    const shown = all.filter((r) => r.date >= supReport.from && r.date <= supReport.to && (!supReport.name || r.name === supReport.name));
    const sums = new Map([["ক্যাশ", 0], ["ব্যাংক", 0]]);
    shown.forEach((r) => sums.set(r.method, (sums.get(r.method) || 0) + r.amount));
    const sumText = Array.from(sums.entries()).map(([m, v]) => escapeHtml(m) + ": " + formatMoney(v)).join(" • ") +
      " • মোট: " + formatMoney(shown.reduce((t, r) => t + r.amount, 0));
    const payRows = shown.map((r) =>
      "<tr><td>" + escapeHtml(r.date) + "</td>" +
      "<td><b>" + escapeHtml(r.name) + '</b><div class="muted-sub">' + escapeHtml(r.note) + "</div></td>" +
      "<td>" + formatMoney(r.amount) + "</td>" +
      "<td>" + escapeHtml(r.method) + '<div class="muted-sub">' + escapeHtml([r.ref, r.by].filter(Boolean).join(" • ")) + "</div></td>" +
      "<td>" + (r.batch ? '<button type="button" class="btn-sm outline sup-pay-cancel" data-batch="' + escapeHtml(r.batch) + '">বাতিল</button>' : "") + "</td></tr>"
    ).join("") || '<tr><td colspan="5" class="empty-cell">এই সময়ে কোনো পেমেন্ট নেই</td></tr>';

    card.innerHTML =
      '<div class="acc-card-head"><h2>সাপ্লায়ার বাকি ও পেমেন্ট</h2></div>' +
      "<div><b>মোট দেনা: " + formatMoney(grand) + "</b></div>" +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>সাপ্লায়ার</th><th>বাকি</th><th></th></tr></thead><tbody>' + balRows + "</tbody></table></div>" +
      payForm +
      '<div id="sup-pay-msg" class="inline-msg"></div>' +
      '<h3 class="acc-subhead" style="margin-top:14px;">পেমেন্ট রিপোর্ট</h3>' +
      '<div class="acc-form-grid">' +
        '<div class="acc-field"><label for="sup-from">থেকে</label><input id="sup-from" type="date" value="' + supReport.from + '" /></div>' +
        '<div class="acc-field"><label for="sup-to">পর্যন্ত</label><input id="sup-to" type="date" value="' + supReport.to + '" /></div>' +
        '<div class="acc-field"><label for="sup-name">সাপ্লায়ার</label><select id="sup-name"><option value="">সবাই</option>' +
          names.map((n) => '<option value="' + escapeHtml(n) + '"' + (n === supReport.name ? " selected" : "") + ">" + escapeHtml(n) + "</option>").join("") + "</select></div>" +
      "</div>" +
      '<div style="margin-top:8px;font-weight:700;">' + sumText + "</div>" +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>তারিখ</th><th>সাপ্লায়ার</th><th>টাকা</th><th>মাধ্যম</th><th></th></tr></thead><tbody>' + payRows + "</tbody></table></div>" +
      '<h3 class="acc-subhead sup-detail-head">বাকির বিস্তারিত</h3>' +
      '<div class="acc-table-wrap sup-detail"><table class="acc-table"><thead><tr><th>তারিখ</th><th>সাপ্লায়ার</th><th>বিবরণ</th><th>বাকি</th></tr></thead><tbody>' +
        (dues.filter((d) => d.direction === "payable" && toNumber(d.balance, 2) > 0).map((d) =>
          "<tr><td>" + escapeHtml(d.date) + "</td><td>" + escapeHtml(d.partyName) + "</td><td>" + escapeHtml(d.note || "") + '</td><td class="neg-val">' + formatMoney(d.balance) + "</td></tr>"
        ).join("") || '<tr><td colspan="4" class="empty-cell">কোনো বাকি নেই</td></tr>') +
      "</tbody></table></div>" +
      '<h3 class="acc-subhead sup-add-head">পুরোনো বা অন্য বাকি যোগ করুন</h3>' +
      '<form id="sup-add-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="sup-add-name">সাপ্লায়ার</label><input id="sup-add-name" list="acc-supplier-list" type="text" autocomplete="off" required /></div>' +
        '<div class="acc-field"><label for="sup-add-amt">বাকি টাকা (৳)</label><input id="sup-add-amt" type="text" inputmode="decimal" required /></div>' +
        '<div class="acc-field"><label for="sup-add-date">তারিখ</label><input id="sup-add-date" type="date" value="' + todayISO() + '" required /></div>' +
        '<div class="acc-field"><label for="sup-add-note">বিবরণ</label><input id="sup-add-note" type="text" placeholder="ঐচ্ছিক" /></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm outline">বাকি যোগ করুন</button></div>' +
      "</form>";

    const kids = Array.from(card.children);
    const at = (sel) => kids.indexOf(card.querySelector(sel));
    const report = kids.findIndex((el) => el.tagName === "H3");
    const detail = at(".sup-detail-head");
    const add = at(".sup-add-head");
    kids[0].remove(); // কার্ডের পুরোনো শিরোনাম; এখন বক্সের শিরোনাম আছে
    [report, detail, add].forEach((i) => kids[i].remove());
    twoColumns(card, [
      [["সাপ্লায়ার বাকি ও পেমেন্ট", kids.slice(1, report)], ["বাকির বিস্তারিত", kids.slice(detail + 1, add)]],
      [["পুরোনো বা অন্য বাকি যোগ করুন", kids.slice(add + 1)], ["পেমেন্ট রিপোর্ট", kids.slice(report + 1, detail)]]
    ]);

    const say = (text, ok) => {
      const el = $("sup-pay-msg");
      if (el) { el.textContent = text; el.style.color = ok ? "var(--gr)" : "var(--rd)"; }
    };
    card.querySelectorAll(".sup-pay-open").forEach((btn) => btn.addEventListener("click", () => {
      supPayKey = btn.getAttribute("data-key");
      renderSupplierMount();
      $("sup-pay-amt")?.focus();
    }));
    $("sup-pay-close")?.addEventListener("click", () => { supPayKey = ""; renderSupplierMount(); });
    $("sup-pay-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const opts = { date: $("sup-pay-date").value, amount: $("sup-pay-amt").value, method: $("sup-pay-method").value, ref: $("sup-pay-ref").value };
      const amount = Math.round(toNumber(opts.amount, 2));
      if (amount > 0 && amount <= open.total && !window.confirm(open.name + " — " + opts.method + " " + formatMoney(amount) + " পরিশোধ সেভ করবেন?")) return;
      const res = paySupplier(supPayKey, opts);
      if (!res.ok) return say(res.message);
      supPayKey = "";
      // রিপোর্টের বাইরের তারিখ হলেও যেন দেখা যায়
      if (opts.date < supReport.from) supReport.from = opts.date;
      if (opts.date > supReport.to) supReport.to = opts.date;
      renderAll();
      say("সংরক্ষিত: " + res.method + " " + formatMoney(res.amount), true);
    });
    [["sup-from", "from"], ["sup-to", "to"], ["sup-name", "name"]].forEach(([id, field]) => {
      $(id)?.addEventListener("change", (e) => { supReport[field] = e.target.value; renderSupplierMount(); });
    });
    $("sup-add-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const res = addDue({
        date: $("sup-add-date").value,
        partyType: "supplier",
        direction: "payable",
        partyName: $("sup-add-name").value,
        amount: $("sup-add-amt").value,
        note: $("sup-add-note").value,
        paymentMethod: "বাকি"
      });
      if (!res.ok) return say(res.message);
      renderAll();
    });
    card.querySelectorAll(".sup-pay-cancel").forEach((btn) => btn.addEventListener("click", () => {
      if (!window.confirm("এই পেমেন্টটি বাতিল করবেন? টাকা আবার বাকিতে যোগ হবে।")) return;
      cancelSupplierPayment(btn.getAttribute("data-batch"));
      renderAll();
    }));
  }

  function renderPurchaseAndBulkMount() {
    const SUPPLIERS_KEY = "ts_suppliers_v1";

    const DEFAULT_SUPPLIERS = [
      { name: "Self Supplier", address: "Townstore", phone: "0000" },
      { name: "Insaf", address: "Satkhira", phone: "01830403780, 01332765847" },
      { name: "Shotomul Agro", address: "Natore", phone: "01780964779" },
      { name: "Shobshotej", address: "Sirajganj", phone: "01713728959" },
      { name: "Grihostho", address: "Jhenaidah", phone: "01999544831" },
      { name: "Forest Spoon", address: "Satkhira", phone: "01959781871" },
      { name: "Kaya", address: "Modhubag, Hatirjheel, Dhaka", phone: "01999245959" },
      { name: "Tuni Bazar", address: "Cox's Bazar, Chattagram", phone: "01730611012" },
      { name: "Nandonik Bazar", address: "Rajshahi", phone: "01782784161" },
      { name: "Ma'idah", address: "Chittagong", phone: "01787433899" },
      { name: "Zero food", address: "Sathia, Pabna", phone: "01923733799" },
      { name: "barakah honey", address: "Khulna", phone: "01973681867" },
      { name: "Vitalix", address: "Kaliganj, Jhenaidah", phone: "01850830669" },
      { name: "Banaspati Agro", address: "Ghatail, Tangail", phone: "01670768072" },
      { name: "Bokul Roy", address: "Ranishankail, Thakurgaon", phone: "01797798494" },
      { name: "Chapai aam bagan", address: "Kansat, Chapainawabganj", phone: "01722976662" },
      { name: "Akhlaq", address: "Mirpur", phone: "01724999485" },
      { name: "Green Oil Mill", address: "Pollibiddut Moar, Joypurhat", phone: "01778238722" },
      { name: "Jahurul", address: "Sirajganj", phone: "01721716893" },
      { name: "Agrofarmbd", address: "Natore", phone: "01325036901" },
      { name: "DNCC Market", address: "Gulshan 1", phone: "01332266666" },
      { name: "Sorol Honey", address: "Chapai Nawabganj", phone: "01303157757" },
      { name: "Rosobali", address: "Bagha, Rajshahi", phone: "01725111150" },
      { name: "Bongio", address: "Rajshahi", phone: "01712986521" },
      { name: "Borhan", address: "Khulna", phone: "01791134784" },
      { name: "Mr. Sohag (Zamzam Traders)", address: "Zamzam Traders", phone: "01703212902" },
      { name: "Samaun Reza Dalim (Sinan Health)", address: "Sinan Health", phone: "01780154915" },
      { name: "Taqaaza", address: "Khulna", phone: "01982894061" },
      { name: "Abdullah Agro", address: "Moulovibazar, Sylhet", phone: "01626195993" },
      { name: "Moktar", address: "Shariatpur", phone: "01405926604" },
      { name: "Projotno", address: "Dhonbari, Tangail", phone: "01712621071" },
      { name: "Wholesale Pi", address: "Bogura", phone: "01685184665" },
      { name: "Zamzam", address: "Khilgaon", phone: "01703212902" },
      { name: "Chashbash", address: "Manikganj", phone: "01679229391" },
      { name: "Freshie Farm", address: "Banasree", phone: "01810470000" },
      { name: "Village Box", address: "Mohadebpur, Naogaon", phone: "01737599284" },
      { name: "Fresh Farmers", address: "Bogura", phone: "01738382746" },
      { name: "Tizarah", address: "South Badda", phone: "01319401256" },
      { name: "Eco ponno", address: "", phone: "01999245959" },
      { name: "Nur Islam", address: "Badalgachhi, Naogaon", phone: "01733500244" },
      { name: "Vola Mrrittshilpo", address: "Chankharpul, Dhaka", phone: "01712608354" },
      { name: "Mustakim Enterprise", address: "Chawkbazar", phone: "01711689629" },
      { name: "Kherua", address: "Sherua, Sherpur, Bogra", phone: "01611067172" }
    ];

    const savedSuppliers = readJSON(SUPPLIERS_KEY, []);
    const supplierMap = new Map();

    function upsertSupplier(name, address, phone) {
      const cleanName = String(name || "").trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      const prev = supplierMap.get(key) || { name: cleanName, address: "", phone: "" };
      supplierMap.set(key, {
        name: cleanName,
        address: String(address || "").trim() || prev.address || "",
        phone: String(phone || "").trim() || prev.phone || ""
      });
    }

    DEFAULT_SUPPLIERS.forEach((s) => upsertSupplier(s.name, s.address, s.phone));
    if (Array.isArray(savedSuppliers)) {
      savedSuppliers.forEach((s) => {
        if (typeof s === "string") upsertSupplier(s, "", "");
        else if (s && typeof s === "object") upsertSupplier(s.name, s.address, s.phone);
      });
    }
    purchases.forEach((p) => {
      upsertSupplier(p.supplierName, p.supplierAddress || "", p.supplierPhone || "");
    });
    dues.forEach((d) => {
      if (d.partyType === "supplier") {
        upsertSupplier(d.partyName, d.partyAddress || "", d.partyPhone || "");
      }
    });

    const supplierList = Array.from(supplierMap.values());
    const supplierOptions = supplierList
      .map((s) => {
        const meta = [s.address, s.phone].filter(Boolean).join(" • ");
        return '<option value="' + escapeHtml(s.name) + '">' + escapeHtml(meta) + "</option>";
      })
      .join("");

    const sortedProds = products.slice().sort((a, b) =>
      a.name.localeCompare(b.name, ["bn", "en"], { sensitivity: "base", numeric: true })
    );

    const datalistOptions = sortedProds
      .map((p) => '<option value="' + escapeHtml(p.name) + " (স্টক: " + formatQty(p.stock) + ')">' + escapeHtml(p.sku) + "</option>")
      .join("");

    const purRows = purchases.slice(0, 30).map((p) => {
      const supMeta = [p.supplierName, p.supplierAddress, p.supplierPhone].filter(Boolean).join(" • ");
      return "<tr>" +
        "<td>" + escapeHtml(p.date) + "</td>" +
        "<td><b>" + escapeHtml(p.productName) + '</b><div class="muted-sub">' + escapeHtml(supMeta) + "</div></td>" +
        "<td>" + formatQty(p.qty) + "</td>" +
        "<td>" + formatMoney(p.totalCost) + "</td>" +
        purchaseStatusCell(p) +
        '<td><button type="button" class="btn-sm pur-del" data-id="' + escapeHtml(p.id) + '">মুছুন</button></td>' +
      "</tr>";
    }).join("") || '<tr><td colspan="6" class="empty-cell">কোনো ক্রয় এন্ট্রি নেই</td></tr>';

    const bulkRows = Object.keys(bulkStockMap).map((pid) => {
      const info = bulkStockMap[pid];
      return "<tr>" +
        "<td><b>" + escapeHtml(info.productName) + "</b></td>" +
        "<td>" + formatQty(info.lastPacketsCreated) + "</td>" +
        "<td>" + (info.sourceName ? escapeHtml(info.sourceName) + ": " + formatQty(info.sourceLeft) + " " + escapeHtml(info.sourceUnit) : formatQty(info.remainderBaseQty) + " " + escapeHtml(info.baseUnit)) + "</td>" +
      "</tr>";
    }).join("") || '<tr><td colspan="3" class="empty-cell">বাল্ক কনভার্সন নেই</td></tr>';

    renderMount("purchase-mount",
      '<datalist id="acc-product-list">' + datalistOptions + "</datalist>" +
      '<datalist id="acc-supplier-list">' + supplierOptions + "</datalist>" +
      '<form id="pur-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="pur-date">তারিখ</label><input id="pur-date" type="date" value="' + todayISO() + '" required /></div>' +
        '<div class="acc-field"><label for="pur-prod-search">পণ্য (নাম বা অক্ষর লিখুন)</label><input id="pur-prod-search" list="acc-product-list" type="text" autocomplete="off" placeholder="পণ্যের নাম লিখুন..." required /></div>' +
        '<div class="acc-field"><label for="pur-qty">পরিমাণ</label><input id="pur-qty" type="text" inputmode="decimal" placeholder="10 বা 1.5" required /></div>' +
        '<div class="acc-field"><label for="pur-cost">ক্রয়দাম (৳)</label><input id="pur-cost" type="text" inputmode="decimal" placeholder="0" required /></div>' +
        '<div class="acc-field"><label for="pur-sup">সাপ্লায়ার (ড্রপডাউন বা নতুন নাম)</label><input id="pur-sup" list="acc-supplier-list" type="text" autocomplete="off" placeholder="সাপ্লায়ার বাছুন বা লিখুন..." /></div>' +
        '<div class="acc-field"><label for="pur-sup-addr">সাপ্লায়ারের ঠিকানা</label><input id="pur-sup-addr" type="text" placeholder="ঠিকানা..." /></div>' +
        '<div class="acc-field"><label for="pur-sup-phone">সাপ্লায়ারের ফোন নম্বর</label><input id="pur-sup-phone" type="text" inputmode="tel" placeholder="01XXXXXXXXX" /></div>' +
        '<div class="acc-field"><label for="pur-paid">পরিশোধ (৳)</label><input id="pur-paid" type="text" inputmode="decimal" placeholder="বাকি থাকলে কম দিন" /></div>' +
        '<div class="acc-field"><label for="pur-pm">পরিশোধের মাধ্যম</label><select id="pur-pm">' + SETTLE_METHODS.map((m) => '<option value="' + escapeHtml(m) + '">' + escapeHtml(m) + "</option>").join("") + "</select></div>" +
        '<div class="acc-field"><label for="pur-ref">রেফারেন্স (ঐচ্ছিক)</label><input id="pur-ref" type="text" placeholder="চেক নং / ট্রানজেকশন আইডি / কার হাতে" /></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">ক্রয় যুক্ত করুন</button><span id="pur-msg" class="inline-msg"></span></div>' +
      "</form>" +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>তারিখ</th><th>পণ্য</th><th>পরিমাণ</th><th>মোট</th><th>অবস্থা</th><th></th></tr></thead><tbody>' + purRows + "</tbody></table></div>" +
      '<hr class="acc-divider" />' +
      '<h3 class="acc-subhead">বাল্ক (g / ml / pcs) → প্যাকেট স্টক</h3>' +
      '<form id="bulk-form" class="acc-form-grid">' +
        '<div class="acc-field acc-span-full"><label for="bulk-src-search">বাল্ক পণ্য (স্টক কমবে)</label><input id="bulk-src-search" list="acc-product-list" type="text" autocomplete="off" placeholder="যেখান থেকে মাল নেবেন..." required /></div>' +
        '<div class="acc-field"><label for="bulk-prod-search">প্যাকেট পণ্য (স্টক বাড়বে)</label><input id="bulk-prod-search" list="acc-product-list" type="text" autocomplete="off" placeholder="পণ্যের নাম লিখুন..." required /></div>' +
        '<div class="acc-field"><label for="bulk-qty">বাল্ক পরিমাণ</label><input id="bulk-qty" type="text" inputmode="decimal" placeholder="যেমন: 25 বা 5000" required /></div>' +
        '<div class="acc-field"><label for="bulk-unit">বাল্ক একক</label><select id="bulk-unit"><option value="kg">কেজি (kg → g)</option><option value="g">গ্রাম (g)</option><option value="l">লিটার (l → ml)</option><option value="ml">মিলি (ml)</option><option value="pcs">পিস (pcs)</option></select></div>' +
        '<div class="acc-field"><label for="pkt-size">প্যাকেট সাইজ</label><input id="pkt-size" type="text" inputmode="decimal" placeholder="500 বা 1.24" required /></div>' +
        '<div class="acc-field"><label for="pkt-unit">প্যাকেট একক</label><select id="pkt-unit"><option value="g">গ্রাম (g)</option><option value="kg">কেজি (kg → g)</option><option value="ml">মিলি (ml)</option><option value="l">লিটার (l → ml)</option><option value="pcs">পিস (pcs)</option></select></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">প্যাকেট স্টকে যোগ করুন</button><span id="bulk-preview" class="inline-msg"></span></div>' +
      "</form>" +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>পণ্য</th><th>তৈরি প্যাকেট</th><th>বাল্কে বাকি</th></tr></thead><tbody>' + bulkRows + "</tbody></table></div>"
    );

    const buy = $("purchase-mount");
    if (buy) {
      const q = (sel) => buy.querySelector(":scope > " + sel);
      const tables = buy.querySelectorAll(":scope > .acc-table-wrap");
      const hr = q("hr");
      const bulkHead = q("h3");
      const bulk = q("#bulk-form");
      const purForm0 = q("#pur-form");
      hr?.remove();
      bulkHead?.remove();
      twoColumns(buy, [
        [["নতুন ক্রয়", [purForm0]], ["ক্রয়ের তালিকা", [tables[0]]]],
        [["বাল্ক → প্যাকেট স্টক", [bulk]], ["বাল্ক স্টকের তালিকা", [tables[1]]]]
      ]);
    }

    const supInput = $("pur-sup");
    const supAddrInput = $("pur-sup-addr");
    const supPhoneInput = $("pur-sup-phone");

    if (supInput) {
      const syncSupplierFields = function () {
        const q = String(supInput.value || "").trim().toLowerCase();
        if (!q) return;
        const matched = supplierList.find((s) => s.name.toLowerCase() === q);
        if (matched) {
          if (supAddrInput && matched.address) supAddrInput.value = matched.address;
          if (supPhoneInput && matched.phone) supPhoneInput.value = matched.phone;
        }
      };
      supInput.addEventListener("input", syncSupplierFields);
      supInput.addEventListener("change", syncSupplierFields);
    }

    const purForm = $("pur-form");
    if (purForm) {
      purForm.addEventListener("submit", function (e) {
        e.preventDefault();
        const prod = resolveProductFromInput($("pur-prod-search") ? $("pur-prod-search").value : "");
        if (!prod) {
          if ($("pur-msg")) { $("pur-msg").textContent = "তালিকা থেকে সঠিক পণ্য নির্বাচন করুন।"; $("pur-msg").style.color = "var(--rd)"; }
          return;
        }
        const qty = toNumber($("pur-qty") ? $("pur-qty").value : 0, 3);
        const unitCost = toNumber($("pur-cost") ? $("pur-cost").value : 0, 2);
        const total = Math.round(qty * unitCost);
        const paidRaw = $("pur-paid") ? $("pur-paid").value : "";
        const paid = paidRaw === "" ? total : toNumber(paidRaw, 2);

        const supName = supInput ? supInput.value.trim() : "";
        const supAddr = supAddrInput ? supAddrInput.value.trim() : "";
        const supPhone = supPhoneInput ? supPhoneInput.value.trim() : "";

        if (supName) {
          upsertSupplier(supName, supAddr, supPhone);
          writeJSON(SUPPLIERS_KEY, Array.from(supplierMap.values()));
        }

        const res = addPurchase({
          date: $("pur-date") ? $("pur-date").value : todayISO(),
          productId: prod.id,
          qty: qty,
          unitCost: unitCost,
          supplierName: supName,
          supplierAddress: supAddr,
          supplierPhone: supPhone,
          paidAmount: paid,
          paymentMethod: $("pur-pm") ? $("pur-pm").value : "ক্যাশ",
          paymentRef: $("pur-ref") ? $("pur-ref").value : ""
        });
        if (!res.ok) {
          if ($("pur-msg")) { $("pur-msg").textContent = res.message; $("pur-msg").style.color = "var(--rd)"; }
          return;
        }

        if (purchases[0]) {
          purchases[0].supplierAddress = supAddr;
          purchases[0].supplierPhone = supPhone;
          writeJSON(KEYS.purchases, purchases);
        }

        renderAll();
        if ($("pur-msg")) {
          $("pur-msg").textContent = "সংরক্ষিত: " + res.entry.productName + " (+" + formatQty(res.entry.qty) + ")";
          $("pur-msg").style.color = "var(--gr)";
        }
      });
    }

    const bulkOpts = function () {
      const src = resolveProductFromInput($("bulk-src-search") ? $("bulk-src-search").value : "");
      const prod = resolveProductFromInput($("bulk-prod-search") ? $("bulk-prod-search").value : "");
      return {
        sourceId: src ? src.id : "",
        productId: prod ? prod.id : "",
        bulkQty: $("bulk-qty") ? $("bulk-qty").value : 0,
        bulkUnit: $("bulk-unit") ? $("bulk-unit").value : "g",
        packetSize: $("pkt-size") ? $("pkt-size").value : 0,
        packetUnit: $("pkt-unit") ? $("pkt-unit").value : "g"
      };
    };
    const describeBulk = function (plan, unit) {
      return formatQty(plan.result.packetsCount) + " প্যাকেট • " + plan.source.name + ": " + formatQty(plan.source.stock) + " → " + formatQty(plan.left) + " " + unit +
        (plan.packetCost > 0 ? " • প্রতি প্যাকেটের কেনা দাম ৳ " + plan.packetCost : " • বাল্ক পণ্যের কেনা দাম নেই, তাই প্যাকেটের দাম বদলাবে না");
    };
    const updateBulkPreview = function () {
      const el = $("bulk-preview");
      if (!el) return;
      const o = bulkOpts();
      if (!o.sourceId || !o.productId || !o.bulkQty || !o.packetSize) { el.textContent = ""; return; }
      const plan = planBulk(o);
      el.textContent = plan.ok ? describeBulk(plan, o.bulkUnit) : plan.message;
      el.style.color = plan.ok ? "var(--gr)" : "var(--rd)";
    };
    ["bulk-src-search", "bulk-prod-search", "bulk-qty", "bulk-unit", "pkt-size", "pkt-unit"].forEach(function (id) {
      const el = $(id);
      if (el) {
        el.addEventListener("input", updateBulkPreview);
        el.addEventListener("change", updateBulkPreview);
      }
    });

    const bulkForm = $("bulk-form");
    if (bulkForm) {
      bulkForm.addEventListener("submit", function (e) {
        e.preventDefault();
        const res = applyBulkConversion(bulkOpts());
        if (res.ok) renderAll();
        const el = $("bulk-preview");
        if (!el) return;
        el.textContent = res.ok ? "+" + formatQty(res.result.packetsCount) + " প্যাকেট যোগ হয়েছে (" + res.product.name + ")" : res.message;
        el.style.color = res.ok ? "var(--gr)" : "var(--rd)";
      });
    }

    document.querySelectorAll(".pur-del").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!window.confirm("এই ক্রয় এন্ট্রিটি মুছবেন?")) return;
        const res = deletePurchase(btn.getAttribute("data-id"));
        if (res.ok) renderAll();
        if ($("pur-msg")) { $("pur-msg").textContent = res.message; $("pur-msg").style.color = res.ok ? "var(--gr)" : "var(--rd)"; }
      });
    });
  }

  function renderExpenseMount() {
    const catOptions = EXPENSE_CATEGORIES
      .map((c) => '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + "</option>")
      .join("");

    const rowsHtml = getAllExpenses().slice(0, 12).map((ex) =>
      "<tr>" +
        "<td>" + escapeHtml(ex.date) + "</td>" +
        "<td><b>" + escapeHtml(ex.category) + "</b>" + (ex.note ? '<div class="muted-sub">' + escapeHtml(ex.note) + "</div>" : "") + "</td>" +
        "<td>" + escapeHtml(ex.paymentMethod) + "</td>" +
        '<td class="neg-val">' + (Number(ex.amount) % 1 ? money2(ex.amount) : formatMoney(ex.amount)) + "</td>" +
        '<td data-exp-action>' + (expenses.some((e) => e.id === ex.id) ? '<button type="button" class="btn-sm outline exp-del" data-id="' + escapeHtml(ex.id) + '">মুছুন</button>' : "") + "</td>" +
      "</tr>"
    ).join("") || '<tr><td colspan="5" class="empty-cell">কোনো খরচ এন্ট্রি নেই</td></tr>';

    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const chargeRows = getChargeRows().filter((r) => inRange(r.date, bounds));
    const totals = chargeRows.reduce((t, r) => ({ gross: t.gross + r.gross, charge: t.charge + r.charge }), { gross: 0, charge: 0 });
    const chargeLine = (label, method, r, bold) =>
      "<tr" + (bold ? ' style="font-weight:700"' : "") + "><td>" + label + "</td><td>" + method + "</td><td>" + money2(r.gross) +
      '</td><td class="neg-val">' + money2(r.charge) + '</td><td class="pos-val">' + money2(r.gross - r.charge) + "</td></tr>";
    const chargeHtml =
      '<h4 class="acc-subhead">বিকাশ ও কার্ড: ব্যাংকে কত আসবে (' + escapeHtml(bounds.from) + " → " + escapeHtml(bounds.to) + ")</h4>" +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>তারিখ</th><th>মাধ্যম</th><th>আদায়</th><th>চার্জ</th><th>ব্যাংকে আসবে</th></tr></thead><tbody>' +
      (chargeRows.length
        ? chargeRows.map((r) => chargeLine(escapeHtml(r.date), r.method, r)).join("") + chargeLine("মোট", "", totals, true)
        : '<tr><td colspan="5" class="empty-cell">এই সময়ে বিকাশ বা কার্ডে আদায় নেই</td></tr>') +
      "</tbody></table></div>";

    renderMount("expense-mount",
      '<form id="exp-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="exp-date">তারিখ</label><input id="exp-date" type="date" value="' + todayISO() + '" required /></div>' +
        '<div class="acc-field"><label for="exp-cat">খরচের খাত</label><select id="exp-cat">' + catOptions + "</select></div>" +
        '<div class="acc-field"><label for="exp-amt">টাকা (৳)</label><input id="exp-amt" type="text" inputmode="decimal" placeholder="0" required /></div>' +
        '<div class="acc-field"><label for="exp-pm">মাধ্যম</label><select id="exp-pm"><option value="ক্যাশ">ক্যাশ</option><option value="বিকাশ">বিকাশ</option><option value="নগদ অ্যাপ">নগদ অ্যাপ</option><option value="ব্যাংক">ব্যাংক</option></select></div>' +
        '<div class="acc-field acc-span-2"><label for="exp-note">বিবরণ</label><input id="exp-note" type="text" placeholder="ঐচ্ছিক নোট" /></div>' +
        '<div class="acc-field acc-span-full"><button type="submit" class="btn-sm">খরচ যুক্ত করুন</button><span id="exp-msg" class="inline-msg"></span></div>' +
      "</form>" +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>তারিখ</th><th>খাত</th><th>মাধ্যম</th><th>খরচ</th><th></th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div>" +
      chargeHtml
    );

    const exp = $("expense-mount");
    if (exp) {
      const kids = Array.from(exp.children);
      twoColumns(exp, [[["নতুন খরচ", kids.slice(0, 1)], ["খরচের তালিকা", kids.slice(1)]]]);
    }

    const expForm = $("exp-form");
    if (expForm) {
      expForm.addEventListener("submit", function (e) {
        e.preventDefault();
        const res = addExpense({
          date: $("exp-date") ? $("exp-date").value : todayISO(),
          category: $("exp-cat") ? $("exp-cat").value : "অন্যান্য খরচ",
          amount: $("exp-amt") ? $("exp-amt").value : 0,
          paymentMethod: $("exp-pm") ? $("exp-pm").value : "ক্যাশ",
          note: $("exp-note") ? $("exp-note").value : ""
        });
        if (!res.ok) {
          if ($("exp-msg")) { $("exp-msg").textContent = res.message; $("exp-msg").style.color = "var(--rd)"; }
          return;
        }
        renderAll();
        if ($("exp-msg")) {
          $("exp-msg").textContent = "খরচ যুক্ত হয়েছে: " + res.entry.category + " (" + formatMoney(res.entry.amount) + ")";
          $("exp-msg").style.color = "var(--gr)";
        }
      });
    }
  
    document.querySelectorAll(".exp-del").forEach((btn) => btn.addEventListener("click", () => {
      const i = expenses.findIndex((e) => e.id === btn.getAttribute("data-id"));
      if (i < 0) return;
      if (!window.confirm("এই খরচটি মুছবেন? " + expenses[i].category + " — " + formatMoney(expenses[i].amount))) return;
      expenses.splice(i, 1);
      saveAccountsState();
      renderAll();
    }));
  }

  function renderDueMount() {
    const pmOptions = PAYMENT_METHODS
      .map((m) => '<option value="' + escapeHtml(m) + '">' + escapeHtml(m) + "</option>")
      .join("");

    const settleMethods1 = SETTLE_METHODS
      .map((m) => '<option value="' + escapeHtml(m) + '">' + escapeHtml(m) + "</option>")
      .join("");

    const settleMethods2 = SETTLE_METHODS
      .map((m, idx) => '<option value="' + escapeHtml(m) + '"' + (idx === 1 ? " selected" : "") + '>' + escapeHtml(m) + "</option>")
      .join("");

    const groupedCustomers = getGroupedReceivableCustomers();

    const custSummaryRows = groupedCustomers.map((c) =>
      "<tr>" +
        "<td><b>" + escapeHtml(c.name) + '</b><div class="muted-sub">' + escapeHtml(c.phone || "ফোন নেই") + "</div></td>" +
        '<td><span class="muted-sub">' + escapeHtml(c.paymentMethod) + "</span></td>" +
        '<td class="neg-val"><b>' + formatMoney(c.totalDue) + "</b></td>" +
        '<td style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button type="button" class="btn-sm" data-open-settle-key="' + escapeHtml(c.key) + '" data-cust-name="' + escapeHtml(c.name) + '" data-cust-phone="' + escapeHtml(c.phone) + '" data-total-due="' + c.totalDue + '">পরিশোধ</button>' +
          '<button type="button" class="btn-sm outline" data-open-statement-name="' + escapeHtml(c.name) + '" data-open-statement-phone="' + escapeHtml(c.phone) + '">A4 স্টেটমেন্ট</button>' +
        "</td>" +
      "</tr>"
    ).join("") || '<tr><td colspan="4" class="empty-cell">কোনো গ্রাহকের বকেয়া নেই</td></tr>';

    const recentDueRows = dues.filter((d) => d.direction !== "payable").slice(0, 30).map((d) => {
      const dirLabel = d.direction === "payable" ? "সাপ্লায়ারকে দেবো" : "গ্রাহকের কাছে পাবো";
      const settled = d.balance <= 0;
      const pmBadge = d.paymentMethod ? '<div class="muted-sub">' + escapeHtml(d.paymentMethod) + "</div>" : "";
      const noteBadge = d.note ? '<div class="muted-sub">' + escapeHtml(d.note) + "</div>" : "";
      return "<tr>" +
        "<td>" + escapeHtml(d.date) + "</td>" +
        "<td><b>" + escapeHtml(d.partyName) + "</b>" + (d.partyPhone ? '<div class="muted-sub">' + escapeHtml(d.partyPhone) + "</div>" : "") + "</td>" +
        "<td>" + dirLabel + pmBadge + noteBadge + "</td>" +
        '<td class="' + (settled ? "pos-val" : "neg-val") + '">' + formatMoney(d.balance) + "</td>" +
        "<td>" + (settled ? '<span class="pos-val">পেইড</span>' : '<button type="button" class="btn-sm outline" data-settle-single-id="' + escapeHtml(d.id) + '" data-party-name="' + escapeHtml(d.partyName) + '" data-bal="' + d.balance + '">পরিশোধ</button>') + "</td>" +
      "</tr>";
    }).join("") || '<tr><td colspan="5" class="empty-cell">কোনো বাকির হিসাব নেই</td></tr>';

    renderMount("due-mount",
      '<form id="due-form" class="acc-form-grid">' +
        '<div class="acc-field"><label for="due-date">তারিখ</label><input id="due-date" type="date" value="' + todayISO() + '" required /></div>' +
        '<input id="due-dir" type="hidden" value="receivable" />' +
        '<div class="acc-field"><label for="due-name">নাম</label><input id="due-name" type="text" placeholder="কাস্টমারের নাম" required /></div>' +
        '<div class="acc-field"><label for="due-phone">ফোন</label><input id="due-phone" type="text" inputmode="tel" placeholder="01XXXXXXXXX" /></div>' +
        '<div class="acc-field"><label for="due-amt">বাকি / ডেলিভারি টাকা (৳)</label><input id="due-amt" type="text" inputmode="decimal" placeholder="0" required /></div>' +
        '<div class="acc-field"><label for="due-pm">পেমেন্ট মাধ্যম</label><select id="due-pm">' + pmOptions + "</select></div>" +
        '<div class="acc-field acc-span-2"><label for="due-note">নোট / ঠিকানা</label><input id="due-note" type="text" placeholder="যেমন: হোম ডেলিভারি, পেমেন্ট ডেলিভারির সময় জানা যাবে" /></div>' +
        '<div class="acc-field acc-span-full">' +
          '<div id="live-customer-due-banner" class="muted-sub" style="margin-bottom:6px;font-weight:600;"></div>' +
          '<button type="submit" class="btn-sm">বাকি / এন্ট্রি যুক্ত করুন</button>' +
          '<button type="button" class="btn-sm outline" id="btn-sync-pos-delivery" style="margin-left:6px;">POS ডেলিভারি সিঙ্ক</button>' +
          '<button type="button" class="btn-sm outline" id="btn-open-typed-statement" style="margin-left:6px;">কাস্টমার স্টেটমেন্ট</button>' +
          '<span id="due-msg" class="inline-msg"></span>' +
        "</div>" +
      "</form>" +
      '<div id="due-settle-panel" style="display:none;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;margin:10px 0;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">' +
          '<strong id="settle-modal-title">বাকি পরিশোধ</strong>' +
          '<button type="button" class="btn-sm outline" id="btn-close-settle-panel">বন্ধ করুন</button>' +
        "</div>" +
        '<div id="settle-modal-info" class="muted-sub" style="margin-bottom:8px;"></div>' +
        '<div class="acc-form-grid">' +
          '<div class="acc-field"><label for="settle-pay-amt">1ম মাধ্যমে টাকা (৳)</label><input id="settle-pay-amt" type="text" inputmode="decimal" /></div>' +
          '<div class="acc-field"><label for="settle-pay-method">1ম পেমেন্ট মাধ্যম</label><select id="settle-pay-method">' + settleMethods1 + "</select></div>" +
          '<div class="acc-field acc-span-full" id="split-toggle-row">' +
            '<button type="button" class="btn-sm outline" id="btn-toggle-split">+ 2য় মাধ্যমে পেমেন্ট যোগ করুন (ক্যাশ + বিকাশ/নগদ)</button>' +
          "</div>" +
          '<div class="acc-field" id="split-row-amt" style="display:none;"><label for="settle-pay-amt-2">2য় মাধ্যমে টাকা (৳)</label><input id="settle-pay-amt-2" type="text" inputmode="decimal" placeholder="0" /></div>' +
          '<div class="acc-field" id="split-row-method" style="display:none;"><label for="settle-pay-method-2">2য় পেমেন্ট মাধ্যম</label><select id="settle-pay-method-2">' + settleMethods2 + "</select></div>" +
          '<div class="acc-field acc-span-full" id="settle-split-live-summary" style="font-size:12px;font-weight:600;"></div>' +
          '<div class="acc-field acc-span-full" style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn-sm" id="btn-settle-full">সব একবারে পরিশোধ</button>' +
            '<button type="button" class="btn-sm outline" id="btn-settle-confirm">পরিশোধ সেভ করুন</button>' +
          "</div>" +
        "</div>" +
      "</div>" +
      '<div id="customer-statement-panel" style="display:none;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:12px;margin:10px 0;"></div>' +
      '<h3 class="acc-subhead" style="margin-top:12px;">কাস্টমারভিত্তিক মোট বকেয়া</h3>' +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>কাস্টমার</th><th>সর্বশেষ মাধ্যম</th><th>মোট বকেয়া</th><th>একশন</th></tr></thead><tbody>' + custSummaryRows + "</tbody></table></div>" +
      '<h3 class="acc-subhead" style="margin-top:14px;">সাম্প্রতিক বাকির লগ</h3>' +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr><th>তারিখ</th><th>নাম</th><th>হিসাব / মাধ্যম</th><th>বকেয়া</th><th>একশন</th></tr></thead><tbody>' + recentDueRows + "</tbody></table></div>"
    );

    if (activeStatementState) {
      activeStatementState = buildCustomerStatementData({
        name: activeStatementState.name,
        phone: activeStatementState.phone,
        preset: activeStatementState.preset,
        from: activeStatementState.fromDate,
        to: activeStatementState.toDate
      });
      renderCustomerStatementPanel(activeStatementState);
    }

    const due = $("due-mount");
    if (due) {
      const kids = Array.from(due.children);
      const custHead = due.querySelector(":scope > h3"); // "কাস্টমারভিত্তিক মোট বকেয়া" এখন বক্সের শিরোনাম
      const title = custHead ? custHead.textContent : "বকেয়া";
      custHead?.remove();
      twoColumns(due, [[["নতুন বাকি / হোম ডেলিভারি", kids.slice(0, 1)], [title, kids.slice(1).filter((el) => el !== custHead)]]]);
    }

    let activeSettleContext = null;
    let isSplitOpen = false;

    const refreshLiveDueBanner = function () {
      const banner = $("live-customer-due-banner");
      if (!banner) return;
      const nameVal = $("due-name") ? $("due-name").value : "";
      const phoneVal = $("due-phone") ? $("due-phone").value : "";
      const info = findCustomerDueSummary(nameVal, phoneVal);
      if (!info || info.totalDue <= 0) {
        banner.textContent = "";
        return;
      }
      banner.innerHTML =
        'এই কাস্টমারের (<span style="color:#0f172a">' +
        escapeHtml(info.name) +
        (info.phone ? " • " + escapeHtml(info.phone) : "") +
        '</span>) বর্তমান মোট বাকি: <span class="neg-val">' +
        formatMoney(info.totalDue) +
        "</span>";
    };

    if ($("due-name")) $("due-name").addEventListener("input", refreshLiveDueBanner);
    if ($("due-phone")) $("due-phone").addEventListener("input", refreshLiveDueBanner);

    if ($("btn-open-typed-statement")) {
      $("btn-open-typed-statement").addEventListener("click", function () {
        const nm = $("due-name") ? $("due-name").value.trim() : "";
        const ph = $("due-phone") ? $("due-phone").value.trim() : "";
        if (!nm && !ph) {
          if ($("due-msg")) {
            $("due-msg").textContent = "কাস্টমারের নাম বা ফোন লিখুন অথবা কাস্টমারভিত্তিক বকেয়া টেবিল থেকে A4 স্টেটমেন্ট চাপুন।";
            $("due-msg").style.color = "var(--rd)";
          }
          return;
        }
        activeStatementState = buildCustomerStatementData({ name: nm, phone: ph, preset: "month" });
        renderCustomerStatementPanel(activeStatementState);
      });
    }

    if ($("btn-sync-pos-delivery")) {
      $("btn-sync-pos-delivery").addEventListener("click", function () {
        sales = readJSON(KEYS.sales, []);
        if (!Array.isArray(sales)) sales = [];
        const added = syncPendingPosDeliveries();
        if (added) {
          saveAccountsState();
        }
        renderAll();
        if ($("due-msg")) {
          $("due-msg").textContent = added
            ? "POS থেকে নতুন পেন্ডিং হোম ডেলিভারি সিঙ্ক হয়েছে।"
            : "POS পেন্ডিং ডেলিভারি লিস্ট আপ-টু-ডেট আছে।";
          $("due-msg").style.color = "var(--gr)";
        }
      });
    }

    const updateSplitSummary = function () {
      const sumEl = $("settle-split-live-summary");
      if (!sumEl || !activeSettleContext) return;
      const a1 = Math.max(0, Math.round(toNumber($("settle-pay-amt") ? $("settle-pay-amt").value : 0, 2)));
      const m1 = $("settle-pay-method") ? $("settle-pay-method").value : "ক্যাশ";
      const a2 = isSplitOpen ? Math.max(0, Math.round(toNumber($("settle-pay-amt-2") ? $("settle-pay-amt-2").value : 0, 2))) : 0;
      const m2 = $("settle-pay-method-2") ? $("settle-pay-method-2").value : "বিকাশ";
      const totalEntered = a1 + a2;
      const rem = Math.max(0, activeSettleContext.maxBalance - totalEntered);

      if (totalEntered > activeSettleContext.maxBalance) {
        sumEl.innerHTML = '<span class="neg-val">সতর্কতা: মোট পরিশোধ (' + formatMoney(totalEntered) + ") বকেয়ার (" + formatMoney(activeSettleContext.maxBalance) + ") চেয়ে বেশি হয়েছে!</span>";
      } else if (isSplitOpen && a2 > 0) {
        sumEl.innerHTML =
          '<span class="pos-val">মোট জমা: ' + formatMoney(totalEntered) +
          " (" + escapeHtml(m1) + " " + formatMoney(a1) + " + " + escapeHtml(m2) + " " + formatMoney(a2) + ")</span>" +
          " • অবশিষ্ট বাকি: <b>" + formatMoney(rem) + "</b>";
      } else {
        sumEl.innerHTML =
          'মোট জমা: <span class="pos-val">' + formatMoney(totalEntered) + "</span> • অবশিষ্ট বাকি: <b>" + formatMoney(rem) + "</b>";
      }
    };

    const setSplitVisibility = function (open) {
      isSplitOpen = !!open;
      if ($("split-row-amt")) $("split-row-amt").style.display = isSplitOpen ? "" : "none";
      if ($("split-row-method")) $("split-row-method").style.display = isSplitOpen ? "" : "none";
      if ($("btn-toggle-split")) {
        $("btn-toggle-split").textContent = isSplitOpen
          ? "− 2য় পেমেন্ট মাধ্যম বাদ দিন"
          : "+ 2য় মাধ্যমে পেমেন্ট যোগ করুন (ক্যাশ + বিকাশ/নগদ)";
      }
      if (!isSplitOpen && $("settle-pay-amt-2")) {
        $("settle-pay-amt-2").value = "";
      }
      updateSplitSummary();
    };

    if ($("btn-toggle-split")) {
      $("btn-toggle-split").addEventListener("click", function () {
        setSplitVisibility(!isSplitOpen);
        if (isSplitOpen && activeSettleContext) {
          const a1 = Math.max(0, Math.round(toNumber($("settle-pay-amt") ? $("settle-pay-amt").value : 0, 2)));
          const rem = Math.max(0, activeSettleContext.maxBalance - a1);
          if ($("settle-pay-amt-2") && rem > 0) {
            $("settle-pay-amt-2").value = String(rem);
          }
          updateSplitSummary();
        }
      });
    }

    ["settle-pay-amt", "settle-pay-method", "settle-pay-amt-2", "settle-pay-method-2"].forEach(function (id) {
      const el = $(id);
      if (el) {
        el.addEventListener("input", updateSplitSummary);
        el.addEventListener("change", updateSplitSummary);
      }
    });

    const openSettleBox = function (ctx) {
      activeSettleContext = ctx;
      const panel = $("due-settle-panel");
      if (!panel) return;
      panel.style.display = "block";
      if ($("settle-modal-title")) {
        $("settle-modal-title").textContent = "পরিশোধ: " + ctx.partyName + (ctx.partyPhone ? " (" + ctx.partyPhone + ")" : "");
      }
      if ($("settle-modal-info")) {
        $("settle-modal-info").textContent = "মোট বকেয়া: " + formatMoney(ctx.maxBalance) + " — এক মাধ্যমে বা দুটি মাধ্যমে ভাগ করে পরিশোধ করতে পারবেন।";
      }
      if ($("settle-pay-amt")) {
        $("settle-pay-amt").value = String(ctx.maxBalance);
        $("settle-pay-amt").focus();
      }
      setSplitVisibility(false);
    };

    if ($("btn-close-settle-panel")) {
      $("btn-close-settle-panel").addEventListener("click", function () {
        activeSettleContext = null;
        if ($("due-settle-panel")) $("due-settle-panel").style.display = "none";
      });
    }

    if ($("btn-settle-full")) {
      $("btn-settle-full").addEventListener("click", function () {
        if (!activeSettleContext) return;
        if (isSplitOpen) {
          const a1 = Math.max(0, Math.round(toNumber($("settle-pay-amt") ? $("settle-pay-amt").value : 0, 2)));
          if (a1 < activeSettleContext.maxBalance && $("settle-pay-amt-2")) {
            $("settle-pay-amt-2").value = String(activeSettleContext.maxBalance - a1);
          } else if ($("settle-pay-amt")) {
            $("settle-pay-amt").value = String(activeSettleContext.maxBalance);
            if ($("settle-pay-amt-2")) $("settle-pay-amt-2").value = "0";
          }
        } else if ($("settle-pay-amt")) {
          $("settle-pay-amt").value = String(activeSettleContext.maxBalance);
        }
        updateSplitSummary();
      });
    }

    if ($("btn-settle-confirm")) {
      $("btn-settle-confirm").addEventListener("click", function () {
        if (!activeSettleContext) return;
        const a1 = Math.max(0, Math.round(toNumber($("settle-pay-amt") ? $("settle-pay-amt").value : 0, 2)));
        const m1 = $("settle-pay-method") ? $("settle-pay-method").value : "ক্যাশ";
        const a2 = isSplitOpen ? Math.max(0, Math.round(toNumber($("settle-pay-amt-2") ? $("settle-pay-amt-2").value : 0, 2))) : 0;
        const m2 = $("settle-pay-method-2") ? $("settle-pay-method-2").value : "বিকাশ";

        const rawList = [];
        if (a1 > 0) rawList.push({ method: m1, amount: a1 });
        if (a2 > 0) rawList.push({ method: m2, amount: a2 });

        const splits = normalizeSplitsArray(rawList);
        const totalPay = splits.reduce((s, sp) => s + sp.amount, 0);

        if (totalPay <= 0 || totalPay > activeSettleContext.maxBalance) {
          if ($("due-msg")) {
            $("due-msg").textContent = "1 থেকে " + activeSettleContext.maxBalance + " ৳ এর মধ্যে সঠিক টাকা লিখুন।";
            $("due-msg").style.color = "var(--rd)";
          }
          return;
        }

        const res =
          activeSettleContext.mode === "customer_total"
            ? settleCustomerTotalDue(activeSettleContext.partyKey, splits)
            : settleDue(activeSettleContext.dueId, splits);

        if (!res.ok) {
          if ($("due-msg")) { $("due-msg").textContent = res.message; $("due-msg").style.color = "var(--rd)"; }
          return;
        }

        const stName = activeSettleContext.partyName;
        const stPhone = activeSettleContext.partyPhone;
        activeSettleContext = null;
        activeStatementState = buildCustomerStatementData({ name: stName, phone: stPhone, preset: "month" });
        renderAll();
        if ($("due-msg")) {
          $("due-msg").textContent =
            formatMoney(res.paidNow) +
            " (" +
            res.method +
            ") পরিশোধ হয়েছে। অবশিষ্ট বাকি: " +
            formatMoney(res.remainingDue !== undefined ? res.remainingDue : (res.item ? res.item.balance : 0));
          $("due-msg").style.color = "var(--gr)";
        }
      });
    }

    const dueForm = $("due-form");
    if (dueForm) {
      dueForm.addEventListener("submit", function (e) {
        e.preventDefault();
        const dir = $("due-dir") ? $("due-dir").value : "receivable";
        const res = addDue({
          date: $("due-date") ? $("due-date").value : todayISO(),
          partyType: dir === "payable" ? "supplier" : "customer",
          partyName: $("due-name") ? $("due-name").value : "",
          partyPhone: $("due-phone") ? $("due-phone").value : "",
          paymentMethod: $("due-pm") ? $("due-pm").value : "হোম ডেলিভারি (পরে জানা যাবে / পেন্ডিং)",
          direction: dir,
          amount: $("due-amt") ? $("due-amt").value : 0,
          note: $("due-note") ? $("due-note").value : ""
        });
        if (!res.ok) {
          if ($("due-msg")) { $("due-msg").textContent = res.message; $("due-msg").style.color = "var(--rd)"; }
          return;
        }
        renderAll();
        if ($("due-msg")) {
          $("due-msg").textContent = "সংরক্ষিত: " + res.entry.partyName + " (" + formatMoney(res.entry.balance) + " • " + res.entry.paymentMethod + ")";
          $("due-msg").style.color = "var(--gr)";
        }
      });
    }

    const dueMount = $("due-mount");
    if (dueMount) {
      dueMount.querySelectorAll("[data-open-settle-key]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          openSettleBox({
            mode: "customer_total",
            partyKey: btn.getAttribute("data-open-settle-key"),
            partyName: btn.getAttribute("data-cust-name") || "গ্রাহক",
            partyPhone: btn.getAttribute("data-cust-phone") || "",
            maxBalance: toNumber(btn.getAttribute("data-total-due"), 2)
          });
        });
      });

      dueMount.querySelectorAll("[data-open-statement-name]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const nm = btn.getAttribute("data-open-statement-name") || "গ্রাহক";
          const ph = btn.getAttribute("data-open-statement-phone") || "";
          activeStatementState = buildCustomerStatementData({ name: nm, phone: ph, preset: "month" });
          renderCustomerStatementPanel(activeStatementState);
          const stmtEl = $("customer-statement-panel");
          if (stmtEl) stmtEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      });

      dueMount.querySelectorAll("[data-settle-single-id]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          openSettleBox({
            mode: "single_due",
            dueId: btn.getAttribute("data-settle-single-id"),
            partyName: btn.getAttribute("data-party-name") || "গ্রাহক",
            partyPhone: "",
            maxBalance: toNumber(btn.getAttribute("data-bal"), 2)
          });
        });
      });
    }
  }

  function renderPnlMount() {
    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const sum = computeSummary(bounds);
    const pnlClass = sum.netProfitLoss > 0 ? "pos-val" : (sum.netProfitLoss < 0 ? "neg-val" : "");

    renderMount("pnl-mount",
      '<div class="pnl-summary">' +
        '<div class="pnl-line"><span>মেয়াদ</span><b>' + escapeHtml(bounds.from) + " → " + escapeHtml(bounds.to) + "</b></div>" +
        '<div class="pnl-line"><span>মোট বিক্রয় (Revenue)</span><b>' + formatBDT(sum.totalSales) + "</b></div>" +
        '<div class="pnl-line"><span>বিক্রিত পণ্যের খরচ (COGS)</span><span>− ' + formatBDT(sum.cogs) + "</span></div>" +
        '<div class="pnl-line"><span>মোট পরিচালন খরচ (Expenses)</span><span>− ' + formatBDT(sum.totalExpense) + "</span></div>" +
        '<hr class="acc-divider" />' +
        '<div class="pnl-line pnl-total"><span>নিট লাভ / ক্ষতি (Net Profit / Loss)</span><b class="' + pnlClass + '">' + formatBDT(sum.netProfitLoss) + "</b></div>" +
      "</div>"
    );
  }

  function buildPrintableReport(modeLabel) {
    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const sum = computeSummary(bounds);

    if ($("print-title")) $("print-title").textContent = "TownStore — " + modeLabel;
    if ($("print-meta")) {
      $("print-meta").textContent = "Period: " + bounds.from + " to " + bounds.to + " | Generated: " + new Date().toLocaleString("en-US");
    }

    const expRows = sum.filteredExpenses.map((e) =>
      "<tr><td>" + escapeHtml(e.date) + "</td><td>" + escapeHtml(e.category) + "</td><td>" + escapeHtml(e.note || "-") + '</td><td style="text-align:right">' + formatBDT(e.amount) + "</td></tr>"
    ).join("") || '<tr><td colspan="4" style="text-align:center">No expenses in selected period</td></tr>';

    if ($("print-body")) {
      $("print-body").innerHTML =
        '<table class="print-table"><tbody>' +
          '<tr><td><b>Total Sales (Revenue)</b></td><td style="text-align:right"><b>' + formatBDT(sum.totalSales) + "</b></td></tr>" +
          '<tr><td><b>Cost of Goods Sold (COGS)</b></td><td style="text-align:right">' + formatBDT(sum.cogs) + "</td></tr>" +
          '<tr><td><b>Total Expenses</b></td><td style="text-align:right">' + formatBDT(sum.totalExpense) + "</td></tr>" +
          '<tr><td><b>Total Purchase</b></td><td style="text-align:right">' + formatBDT(sum.totalPurchase) + "</td></tr>" +
          '<tr><td><b>Net Profit / Loss</b></td><td style="text-align:right"><b>' + formatBDT(sum.netProfitLoss) + "</b></td></tr>" +
        "</tbody></table>" +
        '<h3 style="margin:14px 0 6px">Expense Breakdown</h3>' +
        '<table class="print-table"><thead><tr><th>Date</th><th>Category</th><th>Note</th><th style="text-align:right">Amount</th></tr></thead><tbody>' + expRows + "</tbody></table>";
    }

    if ($("print-sheet")) $("print-sheet").setAttribute("aria-hidden", "false");
    window.print();
  }

  function bindControls() {
    document.querySelectorAll(".filter-bar .chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        document.querySelectorAll(".filter-bar .chip").forEach(function (c) { c.setAttribute("aria-pressed", "false"); });
        chip.setAttribute("aria-pressed", "true");
        const txt = chip.textContent.toLowerCase();
        if (txt.indexOf("monthly") !== -1) activeRange.mode = "monthly";
        else if (txt.indexOf("yearly") !== -1) activeRange.mode = "yearly";
        else if (txt.indexOf("custom") !== -1) activeRange.mode = "custom";
        else activeRange.mode = "today";

        const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
        activeRange.from = bounds.from;
        activeRange.to = bounds.to;

        const dates = document.querySelectorAll('.filter-bar input[type="date"]');
        if (dates[0]) dates[0].value = activeRange.from;
        if (dates[1]) dates[1].value = activeRange.to;

        updateKPIs();
        renderPnlMount();
        renderSalesReportPanel();
      });
    });

    const dateInputs = document.querySelectorAll('.filter-bar input[type="date"]');
    if (dateInputs[0]) dateInputs[0].value = activeRange.from;
    if (dateInputs[1]) dateInputs[1].value = activeRange.to;

    document.querySelectorAll(".filter-bar button").forEach(function (btn) {
      const label = btn.textContent.trim().toLowerCase();
      if (label === "apply") {
        btn.addEventListener("click", function () {
          activeRange.mode = "custom";
          activeRange.from = dateInputs[0] ? dateInputs[0].value : todayISO();
          activeRange.to = dateInputs[1] ? dateInputs[1].value : activeRange.from;
          updateKPIs();
          renderPnlMount();
          renderSalesReportPanel();
        });
      } else if (label.indexOf("print a4") !== -1) {
        btn.addEventListener("click", function () { buildPrintableReport("A4 Financial & P&L Statement"); });
      } else if (label.indexOf("custom print") !== -1) {
        btn.addEventListener("click", function () { buildPrintableReport("Custom Financial Statement"); });
      }
    });

    const resetBtn = $("acc-reset-all-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        const confirmed = window.confirm(
          "সব পুরোনো টেস্ট সেল, বকেয়া, ক্রয় ও খরচের ডেটা মুছে ফেলতে চান?\n(আপনার প্রোডাক্ট লিস্ট ও স্টক অক্ষত থাকবে)"
        );
        if (!confirmed) return;
        resetAllSalesAndAccountsData();
        window.alert("সব পুরোনো সেল ও হিসাব মুছে ফেলা হয়েছে। এখন নতুন করে শুরু করতে পারেন।");
      });
    }

    bindReportAndStockActions();
    bindStockAdjustForm();
  }

  function renderAll() {
    updateKPIs();
    renderPurchaseAndBulkMount();
    renderExpenseMount();
    renderDueMount();
    renderSupplierMount();
    renderLoanMount();
    renderCashMount();
    renderPnlMount();
    renderSalesReportPanel();
    renderInventoryStockPanel();
  }

  window.TownStoreAccounts = {
    keys: KEYS,
    getState: function () {
      return { products: products, customers: customers, sales: sales, purchases: purchases, expenses: expenses, dues: dues, bulkStockMap: bulkStockMap };
    },
    reload: function () {
      loadAllState();
      renderAll();
    },
    resetAllSalesAndAccountsData: resetAllSalesAndAccountsData,
    syncPendingPosDeliveries: syncPendingPosDeliveries,
    buildCustomerStatementData: buildCustomerStatementData,
    printCustomerStatementA4: printCustomerStatementA4,
    toBaseUnits: toBaseUnits,
    calcBulkToPacket: calcBulkToPacket,
    applyBulkConversion: applyBulkConversion,
    addPurchase: addPurchase,
    adjustStock: adjustStock,
    addExpense: addExpense,
    addDue: addDue,
    settleDue: settleDue,
    settleCustomerTotalDue: settleCustomerTotalDue,
    formatMoney: formatMoney,
    formatBDT: formatBDT,
    formatQty: formatQty
  };

  document.addEventListener("DOMContentLoaded", function () {
    loadAllState();
    organizeLayout();
    bindControls();
    renderAll();
    showLayoutTab(layoutTab);
  });

  window.addEventListener("storage", function (e) {
    if (!e || !e.key) return;
    if (
      e.key === KEYS.dues ||
      e.key === KEYS.sales ||
      e.key === KEYS.customers ||
      e.key === KEYS.productsApp ||
      e.key === KEYS.productsLegacy ||
      e.key === KEYS.stockMovement
    ) {
      loadAllState();
      renderAll();
    }
  });
  })(); 
(function attachLowStockAndPO() {
  const LOW_STOCK_LIMIT = 5;

  // পণ্যের নিজের সর্বনিম্ন স্টক, না থাকলে ৫
  function isLowStock(p) {
    let map = {};
    try { map = JSON.parse(localStorage.getItem("ts_min_stock_v1")) || {}; } catch (_) {}
    const v = map[p.sku || p.id];
    return Number(p.stock ?? 0) <= (v === undefined ? LOW_STOCK_LIMIT : Number(v));
  }
  const PO_KEY = "ts_pos_v1";
  const SUP_KEY = "ts_suppliers_v1";
  const UNIT_OPTIONS = ["পিস (pcs)", "কেজি (kg)", "লিটার (L)", "গ্রাম (gm)", "মিলি (ml)", "বক্স/প্যাকেট"];
  let lowStockPanelOpen = false;
  let boundEvents = false;

  function readList(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function writeList(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function detectDefaultUnit(productName, sizeText) {
    const hay = `${productName || ""} ${sizeText || ""}`.toLowerCase();
    if (/\b(kg|কেজি)\b/.test(hay)) return "কেজি (kg)";
    if (/\b(gm|গ্রাম|g)\b/.test(hay)) return "গ্রাম (gm)";
    if (/\b(ml|মিলি)\b/.test(hay)) return "মিলি (ml)";
    if (/\b(l|ltr|liter|লিটার)\b/.test(hay)) return "লিটার (L)";
    if (/\b(box|pack|pkt|বক্স|প্যাকেট)\b/.test(hay)) return "বক্স/প্যাকেট";
    return "পিস (pcs)";
  }

  function getAllProductsSafe() {
    if (typeof products !== "undefined" && Array.isArray(products) && products.length) {
      return products;
    }
    const appList = readList("townstore_pos_products_v1");
    if (appList.length) return appList;
    return readList("ts_products_v1").map((item, idx) => ({
      id: String(item.i || idx + 1),
      sku: String(item.b || ""),
      name: String(item.n || ""),
      size: String(item.s || ""),
      costPrice: Number(item.costPrice || 0) || 0,
      sellPrice: Number(item.p || 0) || 0,
      stock: Number(item.st ?? item.stock ?? 0) || 0
    }));
  }

  function getSuppliersSafe() {
    const map = new Map();

    function addSup(name, address, phone) {
      const cleanName = String(name || "").trim();
      if (!cleanName || cleanName === "সাপ্লায়ার নির্বাচন করুন" || cleanName === "সাপ্লায়ার বাছুন বা লিখুন...") return;
      const key = cleanName.toLowerCase();
      const existing = map.get(key) || { name: cleanName, address: "", phone: "" };
      map.set(key, {
        name: existing.name || cleanName,
        address: existing.address || String(address || "").trim(),
        phone: existing.phone || String(phone || "").trim()
      });
    }

    // ১. পরিচিত কিগুলো থেকে পড়া
    [SUP_KEY, "townstore_suppliers_v1", "ts_suppliers", "suppliers_v1", "suppliers"].forEach((k) => {
      readList(k).forEach((s) => {
        if (!s) return;
        if (typeof s === "string") addSup(s, "", "");
        else if (typeof s === "object") {
          addSup(
            s.name || s.supplierName || s.title || s.label,
            s.address || s.supplierAddress || "",
            s.phone || s.supplierPhone || s.mobile || ""
          );
        }
      });
    });

    // ২. localStorage-এর যেকোনো কি-তে supplier/sup নামে অ্যারে থাকলে সেখান থেকে পড়া
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i) || "";
        if (!/sup/i.test(key) || key === PO_KEY) continue;
        const parsed = readList(key);
        parsed.forEach((s) => {
          if (!s) return;
          if (typeof s === "string") addSup(s, "", "");
          else if (typeof s === "object") {
            addSup(
              s.name || s.supplierName || s.title || s.label,
              s.address || s.supplierAddress || "",
              s.phone || s.supplierPhone || s.mobile || ""
            );
          }
        });
      }
    } catch (_) {}

    // ৩. ক্রয় ও বকেয়া রেকর্ড থেকে সাপ্লায়ার নাম সংগ্রহ
    readList("ts_purchases_v1").forEach((p) => {
      if (!p) return;
      addSup(p.supplierName || p.supplier, p.supplierAddress, p.supplierPhone);
    });

    readList("ts_dues_v1").forEach((d) => {
      if (!d) return;
      if (d.partyType === "supplier" || d.direction === "payable") {
        addSup(d.partyName || d.supplierName, d.partyAddress, d.partyPhone);
      }
    });

    // ৪. পেজের বিদ্যমান datalist বা select অপশন থেকে সাপ্লায়ার নাম সংগ্রহ
    document.querySelectorAll("datalist option, select option").forEach((opt) => {
      if (opt.closest("#ts-lowstock-po-section")) return;
      const parentId = (opt.parentElement?.id || "").toLowerCase();
      const parentListAttr = (opt.parentElement?.getAttribute("list") || "").toLowerCase();
      const isSupElement = /sup/.test(parentId) || /sup/.test(parentListAttr);
      if (isSupElement) {
        addSup(opt.value || opt.textContent, "", "");
      }
    });

    if (!map.size) {
      addSup("সাধারণ সাপ্লায়ার", "", "");
    }

    return Array.from(map.values()).sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""), ["bn", "en"], { sensitivity: "base" })
    );
  }

  function saveSupplierSafe(name, address, phone) {
    const cleanName = String(name || "").trim();
    if (!cleanName) return null;
    const map = new Map();
    getSuppliersSafe().forEach((s) => map.set(s.name.toLowerCase(), s));
    const entry = {
      name: cleanName,
      address: String(address || "").trim(),
      phone: String(phone || "").trim()
    };
    map.set(cleanName.toLowerCase(), entry);
    writeList(SUP_KEY, Array.from(map.values()));
    return entry;
  }

  function isInventorySummaryTabActive() {
    const activeTabBtn = document.querySelector(".acc-tab-btn.active, [data-acc-tab].active, .tab-btn.active");
    const btnText = (activeTabBtn?.textContent || "").trim();
    if (btnText.includes("ইনভেন্টরি ও স্টক সামারি")) return true;

    const invHeading = Array.from(document.querySelectorAll("h1, h2, h3, h4, div")).find((el) =>
      (el.textContent || "").includes("ইনভেন্টরি ও স্টক সামারি (Stock Alert")
    );
    if (invHeading && invHeading.offsetParent !== null) return true;

    return false;
  }

  function ensureContainer() {
    if (document.getElementById("ts-lowstock-po-section")) return;
    const anchor =
      document.querySelector(".acc-tabs") ||
      document.querySelector("main") ||
      document.body;

    if (!document.getElementById("ts-lowstock-blink-style")) {
      const styleEl = document.createElement("style");
      styleEl.id = "ts-lowstock-blink-style";
      styleEl.textContent = `
        @keyframes tsPulseBlink {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.35; transform: scale(0.85); }
        }
        .ts-blink-dot {
          display: inline-block;
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #dc2626;
          animation: tsPulseBlink 1.15s infinite;
          flex-shrink: 0;
        }
        .ts-lowstock-dropdown-panel {
          margin-top: 10px;
          padding: 12px;
          background: #ffffff;
          border: 1px solid #fecaca;
          border-radius: 8px;
          max-height: 270px;
          overflow-y: auto;
        }
        .ts-sup-opt:hover {
          background: #f0fdfa;
        }
      `;
      document.head.appendChild(styleEl);
    }

    const unitOptsHtml = UNIT_OPTIONS.map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join("");

    const wrap = document.createElement("div");
    wrap.id = "ts-lowstock-po-section";
    wrap.style.margin = "14px 0 22px";
    wrap.innerHTML =
      '<div id="ts-low-stock-alert" style="display:none;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:10px 14px;border-radius:10px;margin-bottom:14px;"></div>' +
      '<div id="ts-req-card" style="display:none;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:14px;">' +
        '<h3 style="margin:0 0 10px;font-size:1.05rem;">লো-স্টক পণ্যের চাহিদা WhatsApp-এ পাঠান</h3>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">' +
          '<input id="ts-req-search" type="search" placeholder="পণ্য খুঁজুন..." style="flex:1;min-width:180px;padding:8px;border:1px solid #cbd5e1;border-radius:8px;" />' +
          '<label style="font-size:13px;font-weight:600;cursor:pointer;"><input type="checkbox" id="ts-req-all" /> দেখানো সব বাছুন</label>' +
        "</div>" +
        '<div id="ts-req-list" style="max-height:320px;overflow-y:auto;border-top:1px solid #e2e8f0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,460px),1fr));column-gap:28px;align-content:start;"></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px;">' +
          '<button type="button" id="ts-req-send" style="padding:9px 14px;border:none;border-radius:8px;background:#15803d;color:#fff;font-weight:700;cursor:pointer;">WhatsApp-এ পাঠান</button>' +
          '<button type="button" id="ts-req-copy" style="padding:9px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;font-weight:600;cursor:pointer;">লেখা কপি করুন</button>' +
          '<span id="ts-req-msg" style="font-size:13px;font-weight:600;"></span>' +
        "</div>" +
      "</div>" +
      '<div id="ts-po-card" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;box-shadow:0 2px 8px rgba(15,23,42,0.04);">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">' +
          '<h3 style="margin:0;font-size:1.05rem;">Purchase Order (PO) তৈরি ও তালিকা</h3>' +
          '<button type="button" id="ts-toggle-new-sup" style="padding:6px 10px;border-radius:6px;border:1px solid #0f766e;background:#f0fdfa;color:#0f766e;font-weight:600;cursor:pointer;">+ নতুন সাপ্লায়ার যোগ করুন</button>' +
        "</div>" +
        '<form id="ts-po-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;align-items:end;">' +
          '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">পণ্য (লো-স্টক হাইলাইটেড)</label><select id="ts-po-prod" style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;"></select></div>' +
          '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">সাপ্লায়ার</label>' +
            '<div style="position:relative;">' +
              '<input id="ts-po-sup" type="text" autocomplete="off" placeholder="সাপ্লায়ার খুঁজুন বা ক্লিক করুন..." style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;box-sizing:border-box;" />' +
              '<div id="ts-po-sup-menu" style="display:none;position:absolute;top:100%;left:0;right:0;z-index:9999;background:#fff;border:1px solid #cbd5e1;border-radius:8px;margin-top:4px;max-height:220px;overflow-y:auto;box-shadow:0 8px 20px rgba(15,23,42,0.12);"></div>' +
            '</div>' +
          '</div>' +
          '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">অর্ডার পরিমাণ</label><input id="ts-po-qty" type="number" min="0.01" step="any" placeholder="10" required style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;" /></div>' +
          `<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">একক</label><select id="ts-po-unit" style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;">${unitOptsHtml}</select></div>` +
          '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">একক ক্রয়দাম (৳)</label><input id="ts-po-cost" type="number" min="0" step="any" placeholder="0" required style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;" /></div>' +
          '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">নোট (ঐচ্ছিক)</label><input id="ts-po-note" type="text" placeholder="ডেলিভারি সময় বা শর্ত" style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;" /></div>' +
          '<div><button type="submit" id="ts-po-submit-btn" style="width:100%;padding:9px 12px;border:none;border-radius:8px;background:#0f766e;color:#fff;font-weight:600;cursor:pointer;">PO তৈরি করুন</button></div>' +
          '<div id="ts-new-sup-box" style="display:none;grid-column:1/-1;background:#f8fafc;border:1px dashed #94a3b8;padding:12px;border-radius:8px;">' +
            '<div style="font-size:12.5px;font-weight:700;margin-bottom:8px;color:#0f172a;">নতুন সাপ্লায়ারের তথ্য (PO-এর সাথেই সেভ হবে)</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">' +
              '<input id="ts-new-sup-name" type="text" placeholder="সাপ্লায়ারের নাম *" style="padding:8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;" />' +
              '<input id="ts-new-sup-addr" type="text" placeholder="ঠিকানা" style="padding:8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;" />' +
              '<input id="ts-new-sup-phone" type="text" placeholder="ফোন নম্বর" style="padding:8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;" />' +
              '<button type="button" id="ts-save-new-sup-btn" style="padding:8px 12px;border:none;border-radius:6px;background:#1e293b;color:#fff;font-weight:600;cursor:pointer;">সাপ্লায়ার সেভ করুন</button>' +
            "</div>" +
          "</div>" +
        "</form>" +
        '<div id="ts-po-msg" style="margin-top:8px;font-size:13px;font-weight:600;"></div>' +
        '<div style="overflow-x:auto;margin-top:12px;"><table style="width:100%;border-collapse:collapse;font-size:13px;"><thead><tr style="background:#f1f5f9;text-align:left;"><th style="padding:8px;">PO নং ও তারিখ</th><th style="padding:8px;">পণ্য ও নোট</th><th style="padding:8px;">সাপ্লায়ার তথ্য</th><th style="padding:8px;">পরিমাণ ও একক</th><th style="padding:8px;">মোট</th><th style="padding:8px;">স্ট্যাটাস</th><th style="padding:8px;text-align:right;">অ্যাকশন / প্রিন্ট</th></tr></thead><tbody id="ts-po-tbody"></tbody></table></div>' +
      "</div>";

    // ইনভেন্টরি প্যানেলের ভেতরে বসে, যাতে ওপরের বক্সগুলোর সমান চওড়া থাকে
    const host = document.getElementById("panel-inventory-stock");
    if (host) {
      wrap.style.padding = "0";
      wrap.style.margin = "14px 0 0";
      wrap.style.maxWidth = "none";
      wrap.style.background = "none";
      wrap.style.border = "none";
      host.appendChild(wrap);
    } else {
      anchor.parentNode.insertBefore(wrap, anchor.nextSibling);
    }
  }

  window.toggleLowStockPanel = function () {
    lowStockPanelOpen = !lowStockPanelOpen;
    const panel = document.getElementById("ts-lowstock-panel");
    const btn = document.getElementById("ts-lowstock-toggle-btn");
    if (panel) panel.style.display = lowStockPanelOpen ? "block" : "none";
    if (btn) btn.textContent = lowStockPanelOpen ? "লুকান ▲" : "তালিকা দেখুন ▼";
  };

  window.filterLowStockChips = function (queryText) {
    const q = String(queryText || "").trim().toLowerCase();
    document.querySelectorAll("[data-lowstock-chip]").forEach((el) => {
      const name = (el.getAttribute("data-lowstock-chip") || "").toLowerCase();
      el.style.display = !q || name.includes(q) ? "inline-block" : "none";
    });
  };

  window.createPOFromLowStock = function (productId) {
    ensureContainer();
    const sectionEl = document.getElementById("ts-lowstock-po-section");
    if (sectionEl) sectionEl.style.display = "block";

    renderLowStockAndPO();
    const prodSel = document.getElementById("ts-po-prod");
    const qtyInp = document.getElementById("ts-po-qty");
    const unitSel = document.getElementById("ts-po-unit");
    const costInp = document.getElementById("ts-po-cost");
    const msgEl = document.getElementById("ts-po-msg");

    const allProds = getAllProductsSafe();
    const p = allProds.find((x) => String(x.id) === String(productId));

    if (prodSel && p) {
      prodSel.value = String(p.id);
      if (unitSel) unitSel.value = detectDefaultUnit(p.name, p.size);
      if (costInp) costInp.value = String(Number(p.costPrice || 0) || 0);
    }
    if (qtyInp && !qtyInp.value) qtyInp.value = "10";
    if (msgEl && p) {
      msgEl.textContent = `PO ফর্মে "${p.name}" সিলেক্ট করা হয়েছে। সাপ্লায়ার ও পরিমাণ দিয়ে "PO তৈরি করুন" চাপুন।`;
      msgEl.style.color = "#0f766e";
    }
    document.getElementById("ts-po-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  window.printPOOrder = function (poId) {
    const pos = readList(PO_KEY);
    const po = pos.find((item) => item.id === poId);
    if (!po) return;

    const unitLabel = po.unit || "পিস (pcs)";
    const totalVal = Number(po.totalCost ?? Math.round(Number(po.qty || 0) * Number(po.unitCost || 0))) || 0;
    const unitCostVal = Number(po.unitCost || 0);

    const win = window.open("", "_blank", "width=820,height=680");
    if (!win) {
      alert("পপ-আপ ব্লক করা থাকতে পারে। অনুগ্রহ করে পপ-আপ অনুমতি দিন।");
      return;
    }

    win.document.write(`<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <title>Purchase Order - ${escHtml(po.id)}</title>
  <style>
    body { font-family: Arial, "Noto Sans Bengali", sans-serif; color: #0f172a; margin: 28px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f766e; padding-bottom: 14px; margin-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 700; color: #0f766e; }
    .meta { text-align: right; font-size: 13px; line-height: 1.6; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
    .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; background: #f8fafc; font-size: 13px; line-height: 1.65; }
    .box-title { font-weight: 700; color: #0f766e; margin-bottom: 6px; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 10px; text-align: left; }
    th { background: #f1f5f9; }
    .right { text-align: right; }
    .note { margin-top: 16px; padding: 10px 12px; border-left: 4px solid #0f766e; background: #f0fdfa; font-size: 13px; }
    .print-btn { margin-top: 22px; padding: 10px 18px; background: #0f766e; color: #fff; border: none; border-radius: 6px; font-size: 14px; cursor: pointer; }
    @media print { .no-print { display: none; } body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">TownStore — Purchase Order (PO)</div>
      <div style="font-size:12.5px;color:#475569;margin-top:4px;">House 11, Road 12, DIT Project, Dhaka 1212 • 01611581819, 01720003870</div>

    </div>
    <div class="meta">
      <div><b>PO নম্বর:</b> ${escHtml(po.id)}</div>
      <div><b>তারিখ:</b> ${escHtml(po.date)}</div>
      <div><b>স্ট্যাটাস:</b> ${po.status === "received" ? "ক্রয়ে যুক্ত" : "পেন্ডিং PO"}</div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <div class="box-title">সাপ্লায়ারের তথ্য (To)</div>
      <div><b>নাম:</b> ${escHtml(po.supplierName || "সাধারণ সাপ্লায়ার")}</div>
      <div><b>ফোন:</b> ${escHtml(po.supplierPhone || "—")}</div>
      <div><b>ঠিকানা:</b> ${escHtml(po.supplierAddress || "—")}</div>
    </div>
    <div class="box">
      <div class="box-title">ক্রেতা / ডেলিভারি তথ্য (Ship To)</div>
      <div><b>প্রতিষ্ঠান:</b> TownStore</div>
      <div><b>ঠিকানা:</b> House 11, Road 12, DIT Project, Dhaka 1212</div>
      <div><b>যোগাযোগ:</b> 01611581819, 01720003870</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>পণ্য</th>
        <th>পরিমাণ</th>
        <th>একক</th>
        <th class="right">একক দর (৳)</th>
        <th class="right">মোট (৳)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><b>${escHtml(po.productName)}</b></td>
        <td>${escHtml(po.qty)}</td>
        <td>${escHtml(unitLabel)}</td>
        <td class="right">৳ ${unitCostVal.toLocaleString("en-US")}</td>
        <td class="right"><b>৳ ${totalVal.toLocaleString("en-US")}</b></td>
      </tr>
    </tbody>
  </table>

  <div class="note">
    <b>নোট / শর্তাবলি:</b> ${escHtml(po.note || "নির্ধারিত পরিমাণ ও গুণগত মান অনুযায়ী পণ্য সরবরাহের অনুরোধ করা হলো।")}
  </div>

  <div class="no-print">
    <button type="button" class="print-btn" onclick="window.print()">প্রিন্ট / Save as PDF</button>
  </div>
</body>
</html>`);
    win.document.close();
  };

  // PO-র বার্তা লিখে WhatsApp খোলে; সাপ্লায়ারের গ্রুপ সেখানে বেছে নিতে হয়
  let askPOId = ""; // যে PO পাঠানো হলো, তার পাশে "পাঠিয়েছেন?" দেখাবে

  function orderedDate(productName) {
    const po = readList(PO_KEY).find((x) => x.productName === productName && x.orderedAt && x.status !== "received");
    return po ? po.orderedAt : "";
  }

  window.markPOOrdered = function (poId, ordered) {
    askPOId = "";
    const pos = readList(PO_KEY);
    const po = pos.find((item) => item.id === poId);
    if (po && po.status !== "received") {
      if (ordered) {
        po.orderedAt = new Date().toLocaleDateString("en-GB");
        po.orderedBy = typeof currentUserName === "function" ? currentUserName() : "";
      } else {
        delete po.orderedAt;
        delete po.orderedBy;
      }
      writeList(PO_KEY, pos);
      window.TownStoreAccounts?.reload();
    }
    renderLowStockAndPO();
  };

  window.dismissPOAsk = function () {
    askPOId = "";
    renderLowStockAndPO();
  };

  window.sendPOWhatsApp = function (poId) {
    const pos = readList(PO_KEY);
    const po = pos.find((item) => item.id === poId);
    if (!po) return;
    const money = (v) => "৳ " + Number(v || 0).toLocaleString("en-US");
    const lines = [
      "TownStore — Purchase Order",
      `PO নং: ${po.id}`,
      `তারিখ: ${po.date}`,
      "",
      `পণ্য: ${po.productName}`,
      `পরিমাণ: ${po.qty} ${String(po.unit || "পিস").split(" (")[0]}`
    ];
    if (Number(po.unitCost) > 0) {
      lines.push(`একক দর: ${money(po.unitCost)}`, `মোট: ${money(po.totalCost)}`);
    }
    if (po.note) lines.push(`নোট: ${po.note}`);
    lines.push("", "ডেলিভারি: House 11, Road 12, DIT Project, Dhaka 1212", "যোগাযোগ: 01611581819, 01720003870");

    window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank");
    if (!po.orderedAt) askPOId = po.id;
    renderLowStockAndPO();
  };

  window.convertPOToPurchase = function (poId) {
    const pos = readList(PO_KEY);
    const idx = pos.findIndex((item) => item.id === poId);
    if (idx === -1) return;
    const po = pos[idx];
    if (po.status === "received") return;

    if (typeof window.__tsConvertPO === "function") {
      const unitPrefix = po.unit ? `[${po.unit}] ` : "";
      const res = window.__tsConvertPO({
        ...po,
        note: unitPrefix + (po.note ? po.note : "PO থেকে ক্রয়")
      });
      if (res && res.ok === false) {
        alert(res.message || "ক্রয়ে রূপান্তর করা যায়নি।");
        return;
      }
    } else {
      alert("মূল addPurchase ফাংশনের সাথে কানেক্ট করা যায়নি।");
      return;
    }

    pos[idx].status = "received";
    writeList(PO_KEY, pos);

    if (typeof loadAllState === "function") {
      try { loadAllState(); } catch (_) {}
    }
    window.TownStoreAccounts?.reload();
    renderLowStockAndPO();
  };

  window.deletePO = function (poId) {
    const pos = readList(PO_KEY).filter((item) => item.id !== poId);
    writeList(PO_KEY, pos);
    renderLowStockAndPO();
  };

  function renderSupMenu(filterText) {
    const menu = document.getElementById("ts-po-sup-menu");
    const supInp = document.getElementById("ts-po-sup");
    if (!menu || !supInp) return;

    const q = String(filterText || "").trim().toLowerCase();
    const sups = getSuppliersSafe().filter((s) => {
      if (!q) return true;
      return (
        String(s.name || "").toLowerCase().includes(q) ||
        String(s.phone || "").toLowerCase().includes(q) ||
        String(s.address || "").toLowerCase().includes(q)
      );
    });

    if (!sups.length) {
      menu.innerHTML = '<div style="padding:8px 10px;font-size:12.5px;color:#64748b;">কোনো সাপ্লায়ার মেলেনি</div>';
      return;
    }

    menu.innerHTML = sups
      .map((s) => {
        const info = [s.phone, s.address].filter(Boolean).join(" • ");
        return `<div class="ts-sup-opt" data-sup-name="${escHtml(s.name)}" style="padding:8px 10px;cursor:pointer;border-bottom:1px solid #f1f5f9;font-size:13px;">` +
          `<div><b>${escHtml(s.name)}</b></div>` +
          (info ? `<div style="font-size:11.5px;color:#64748b;">${escHtml(info)}</div>` : "") +
        `</div>`;
      })
      .join("");
  }
  window.__tsRenderSupMenu = renderSupMenu;

  // ===== লো-স্টক চাহিদা (WhatsApp) =====
  const reqState = {}; // পণ্য id → { checked, qty, unit }; পেজ নতুন করে আঁকলেও টিক থাকে

  function reqDefaults(p) {
    let map = {};
    try { map = JSON.parse(localStorage.getItem("ts_min_stock_v1")) || {}; } catch (_) {}
    const v = map[p.sku || p.id];
    const min = v === undefined ? LOW_STOCK_LIMIT : Number(v);
    // প্রস্তাবিত পরিমাণ: সর্বনিম্নের দ্বিগুণ পর্যন্ত ভরতে যত লাগে
    const qty = Math.max(1, Math.ceil(min * 2 - Number(p.stock || 0)));
    return { checked: false, qty: String(qty), unit: detectDefaultUnit(p.name, p.size) };
  }

  function renderRequisition(lowItems) {
    const card = document.getElementById("ts-req-card");
    const list = document.getElementById("ts-req-list");
    if (!card || !list) return;
    card.style.display = lowItems.length ? "block" : "none";

    const scroll = list.scrollTop;
    list.innerHTML = lowItems
      .map((p) => {
        const id = String(p.id);
        const def = reqDefaults(p);
        const st = reqState[id] || def;
        const opts = UNIT_OPTIONS.map((u) => `<option${u === st.unit ? " selected" : ""}>${escHtml(u)}</option>`).join("");
        return `<div data-req-id="${escHtml(id)}" data-req-name="${escHtml(p.name)}" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid #f1f5f9;font-size:13.5px;">` +
          `<label style="flex:1;min-width:190px;cursor:pointer;"><input type="checkbox" class="ts-req-check"${st.checked ? " checked" : ""} /> <b>${escHtml(p.name)}</b> <span style="color:#991b1b;">(স্টক: ${escHtml(p.stock)})</span>${orderedDate(p.name) ? ` <span style="color:#1d4ed8;font-weight:700;font-size:12px;">অর্ডার দেওয়া হয়েছে • ${escHtml(orderedDate(p.name))}</span>` : ""}</label>` +
          `<input type="number" class="ts-req-qty" min="0.01" step="any" value="${escHtml(st.qty)}" aria-label="পরিমাণ" style="width:80px;padding:6px;border:1px solid #cbd5e1;border-radius:6px;" />` +
          `<select class="ts-req-unit" aria-label="একক" style="padding:6px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;">${opts}</select>` +
        "</div>";
      })
      .join("");
    filterRequisition();
    list.scrollTop = scroll;
  }

  function filterRequisition() {
    const q = (document.getElementById("ts-req-search")?.value || "").trim().toLowerCase();
    document.querySelectorAll("[data-req-id]").forEach((row) => {
      row.style.display = !q || row.getAttribute("data-req-name").toLowerCase().includes(q) ? "flex" : "none";
    });
  }

  function rememberRow(row) {
    reqState[row.getAttribute("data-req-id")] = {
      checked: row.querySelector(".ts-req-check").checked,
      qty: row.querySelector(".ts-req-qty").value,
      unit: row.querySelector(".ts-req-unit").value
    };
  }

  function sayReq(text, ok) {
    const el = document.getElementById("ts-req-msg");
    if (!el) return;
    el.textContent = text;
    el.style.color = ok ? "#15803d" : "#b91c1c";
  }

  function buildRequisitionText() {
    const lines = [];
    let bad = "";
    getAllProductsSafe().filter(isLowStock).forEach((p) => {
      const st = reqState[String(p.id)];
      if (!st || !st.checked) return;
      const qty = Number(st.qty);
      if (!(qty > 0)) { bad = p.name; return; }
      lines.push(`${lines.length + 1}. ${p.name} — ${qty} ${st.unit.split(" (")[0]}`);
    });
    if (bad) { sayReq(`"${bad}" পণ্যের পরিমাণ ঠিক করুন।`); return ""; }
    if (!lines.length) { sayReq("আগে অন্তত একটি পণ্যে টিক দিন।"); return ""; }
    return `TownStore — পণ্যের চাহিদা (${new Date().toLocaleDateString("en-GB")})\n\n${lines.join("\n")}\n\nমোট ${lines.length}টি পণ্য`;
  }

  function copyRequisition(text, note) {
    const fail = () => sayReq("কপি করা যায়নি।");
    if (!navigator.clipboard) return fail();
    navigator.clipboard.writeText(text).then(() => sayReq(note, true), fail);
  }

  function bindRequisitionEvents() {
    const onEdit = (e) => {
      const t = e.target;
      if (t.id === "ts-req-search") return filterRequisition();
      if (t.id === "ts-req-all") {
        document.querySelectorAll("[data-req-id]").forEach((row) => {
          // আগে অর্ডার দেওয়া পণ্য "সব বাছুন"-এ বাদ থাকে
          if (row.style.display === "none" || (t.checked && orderedDate(row.getAttribute("data-req-name")))) return;
          row.querySelector(".ts-req-check").checked = t.checked;
          rememberRow(row);
        });
        return;
      }
      const row = t.closest && t.closest("[data-req-id]");
      if (row) rememberRow(row);
    };
    document.addEventListener("input", onEdit);
    document.addEventListener("change", onEdit);

    document.addEventListener("click", (e) => {
      const send = e.target.closest("#ts-req-send");
      if (!send && !e.target.closest("#ts-req-copy")) return;
      const text = buildRequisitionText();
      if (!text) return;
      if (!send) return copyRequisition(text, "কপি হয়েছে।");
      const encoded = encodeURIComponent(text);
      // খুব লম্বা তালিকা লিংকে যায় না, তখন কপি করে পেস্ট করতে হবে
      if (encoded.length > 6000) return copyRequisition(text, "তালিকা লম্বা, তাই কপি হয়েছে। WhatsApp-এ পেস্ট করুন।");
      window.open("https://wa.me/?text=" + encoded, "_blank");
      sayReq("WhatsApp খুলছে, সেখানে প্রাপক বেছে পাঠান।", true);
    });
  }

  function renderLowStockAndPO() {
    ensureContainer();
    const sectionEl = document.getElementById("ts-lowstock-po-section");
    const showHere = isInventorySummaryTabActive();
    if (!showHere) {
      if (sectionEl) sectionEl.style.display = "none";
      return;
    }
    if (sectionEl) sectionEl.style.display = "block";

    const allProds = getAllProductsSafe();
    const lowItems = allProds.filter(isLowStock);
    const alertBox = document.getElementById("ts-low-stock-alert");

    if (alertBox) {
      if (lowItems.length) {
        alertBox.style.display = "block";
        const dropdownOptions = lowItems
          .map((p) => {
            const st = Number(p.stock ?? 0);
            return `<option value="${escHtml(String(p.id))}">${escHtml(p.name)} (স্টক: ${st})${orderedDate(p.name) ? " ✓ অর্ডার দেওয়া" : ""}</option>`;
          })
          .join("");

        const chipsHtml = lowItems
          .map((p) => {
            const st = Number(p.stock ?? 0);
            const safeId = String(p.id).replace(/'/g, "\\'");
            return `<button type="button" data-lowstock-chip="${escHtml(p.name || "")}" onclick="window.createPOFromLowStock('${safeId}')" style="margin:3px 5px 0 0;padding:4px 9px;border-radius:999px;border:1px solid #fca5a5;background:#fef2f2;color:#991b1b;font-size:12px;font-weight:600;cursor:pointer;">+ PO: ${escHtml(p.name)} (${st})${orderedDate(p.name) ? " ✓ অর্ডার দেওয়া" : ""}</button>`;
          })
          .join("");

        alertBox.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="ts-blink-dot" title="লো-স্টক নোটিফিকেশন"></span>' +
              `<span><b>লো-স্টক নোটিফিকেশন:</b> ${lowItems.length}টি পণ্য</span>` +
              '<select id="ts-lowstock-quick-select" onchange="if(this.value){window.createPOFromLowStock(this.value);this.value=\'\';}" style="padding:5px 8px;border:1px solid #f87171;border-radius:6px;background:#fff;color:#7f1d1d;font-size:12px;max-width:250px;">' +
                '<option value="">দ্রুত PO নিতে পণ্য বাছুন...</option>' +
                dropdownOptions +
              "</select>" +
            "</div>" +
            '<button type="button" id="ts-lowstock-toggle-btn" onclick="window.toggleLowStockPanel()" style="padding:5px 10px;border-radius:6px;border:1px solid #dc2626;background:#ffffff;color:#b91c1c;font-size:12px;font-weight:700;cursor:pointer;">' +
              (lowStockPanelOpen ? "লুকান ▲" : "তালিকা দেখুন ▼") +
            "</button>" +
          "</div>" +
          `<div id="ts-lowstock-panel" class="ts-lowstock-dropdown-panel" style="display:${lowStockPanelOpen ? "block" : "none"};">` +
            '<input type="text" oninput="window.filterLowStockChips(this.value)" placeholder="লো-স্টক পণ্য খুঁজুন..." style="width:100%;padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;margin-bottom:8px;box-sizing:border-box;font-size:12.5px;" />' +
            `<div>${chipsHtml}</div>` +
          "</div>";
      } else {
        lowStockPanelOpen = false;
        alertBox.style.display = "none";
        alertBox.innerHTML = "";
      }
    }

    renderRequisition(lowItems);

    const prodSel = document.getElementById("ts-po-prod");
    if (prodSel) {
      const prevProd = prodSel.value;
      prodSel.innerHTML = allProds
        .map((p) => {
          const st = Number(p.stock ?? 0);
          const tag = isLowStock(p) ? ` [LOW: ${st}]` : ` (স্টক: ${st})`;
          return `<option value="${escHtml(String(p.id))}">${escHtml(p.name)}${escHtml(tag)}${orderedDate(p.name) ? " ✓ অর্ডার দেওয়া" : ""}</option>`;
        })
        .join("");
      if (prevProd) prodSel.value = prevProd;
    }

    renderSupMenu(document.getElementById("ts-po-sup")?.value || "");

    const tbody = document.getElementById("ts-po-tbody");
    const pos = readList(PO_KEY);
    if (tbody) {
      if (!pos.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="padding:12px;text-align:center;color:#64748b;">এখনও কোনো Purchase Order তৈরি হয়নি</td></tr>';
      } else {
        tbody.innerHTML = pos
          .map((po) => {
            const isRec = po.status === "received";
            const unitLabel = po.unit || "পিস (pcs)";
            const totalVal = Number(po.totalCost ?? Math.round(Number(po.qty || 0) * Number(po.unitCost || 0))) || 0;
            const supMeta = [po.supplierPhone, po.supplierAddress].filter(Boolean).join(" • ");
            const safePoId = String(po.id).replace(/'/g, "\\'");
            return `<tr style="border-bottom:1px solid #e2e8f0;">
              <td style="padding:8px;"><div><b>${escHtml(po.id)}</b></div><div style="font-size:11.5px;color:#64748b;">${escHtml(po.date)}</div></td>
              <td style="padding:8px;"><div><b>${escHtml(po.productName)}</b></div>${po.note ? `<div style="font-size:11.5px;color:#475569;">নোট: ${escHtml(po.note)}</div>` : ""}</td>
              <td style="padding:8px;"><div><b>${escHtml(po.supplierName || "সাধারণ সাপ্লায়ার")}</b></div>${supMeta ? `<div style="font-size:11.5px;color:#64748b;">${escHtml(supMeta)}</div>` : ""}</td>
              <td style="padding:8px;"><b>${escHtml(po.qty)}</b> <span style="font-size:12px;color:#334155;">${escHtml(unitLabel)}</span></td>
              <td style="padding:8px;"><b>৳ ${totalVal.toLocaleString("en-US")}</b><div style="font-size:11px;color:#64748b;">দর: ৳ ${Number(po.unitCost || 0).toLocaleString("en-US")}</div></td>
              <td style="padding:8px;"><span style="padding:3px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:${isRec ? "#dcfce7" : po.orderedAt ? "#dbeafe" : "#fef3c7"};color:${isRec ? "#166534" : po.orderedAt ? "#1d4ed8" : "#92400e"};">${isRec ? "ক্রয়ে যুক্ত" : po.orderedAt ? "অর্ডার দেওয়া হয়েছে" : "পেন্ডিং PO"}</span>
                ${!isRec && po.orderedAt ? `<div style="font-size:11px;color:#64748b;margin-top:4px;">${escHtml([po.orderedAt, po.orderedBy].filter(Boolean).join(" • "))}</div>` : ""}
                ${!isRec && askPOId === po.id ? `<div style="margin-top:6px;font-size:12px;font-weight:700;">গ্রুপে পাঠিয়েছেন?
                  <button type="button" onclick="window.markPOOrdered('${safePoId}', true)" style="padding:3px 9px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;cursor:pointer;">হ্যাঁ</button>
                  <button type="button" onclick="window.dismissPOAsk()" style="padding:3px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;">না</button></div>` : ""}
              </td>
              <td style="padding:8px;text-align:right;white-space:nowrap;">
                <button type="button" onclick="window.printPOOrder('${safePoId}')" style="padding:4px 8px;border:1px solid #0284c7;border-radius:6px;background:#f0f9ff;color:#0369a1;font-size:12px;font-weight:600;cursor:pointer;margin-right:4px;">প্রিন্ট / PDF</button>
                ${!isRec ? `<button type="button" onclick="window.sendPOWhatsApp('${safePoId}')" style="padding:4px 8px;border:none;border-radius:6px;background:#15803d;color:#fff;font-size:12px;font-weight:600;cursor:pointer;margin-right:4px;">গ্রুপে পাঠান</button>` : ""}
                ${!isRec ? `<button type="button" onclick="window.markPOOrdered('${safePoId}', ${!po.orderedAt})" style="padding:4px 8px;border:1px solid #1d4ed8;border-radius:6px;background:#eff6ff;color:#1d4ed8;font-size:12px;cursor:pointer;margin-right:4px;">${po.orderedAt ? "চিহ্ন তুলুন" : "অর্ডার দিয়েছি"}</button>` : ""}
                ${!isRec ? `<button type="button" onclick="window.convertPOToPurchase('${safePoId}')" style="padding:4px 8px;border:none;border-radius:6px;background:#15803d;color:#fff;font-size:12px;cursor:pointer;margin-right:4px;">ক্রয়ে নিন</button>` : ""}
                <button type="button" onclick="window.deletePO('${safePoId}')" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#b91c1c;font-size:12px;cursor:pointer;">মুছুন</button>
              </td>
            </tr>`;
          })
          .join("");
      }
    }
  }

  function bindAllPOEvents() {
    if (boundEvents) return;
    boundEvents = true;
    bindRequisitionEvents();

    document.addEventListener("focusin", function (e) {
      if (e.target && e.target.id === "ts-po-sup") {
        window.__tsRenderSupMenu?.("");
        const menu = document.getElementById("ts-po-sup-menu");
        if (menu) menu.style.display = "block";
      }
    });

    document.addEventListener("input", function (e) {
      if (e.target && e.target.id === "ts-po-sup") {
        window.__tsRenderSupMenu?.(e.target.value);
        const menu = document.getElementById("ts-po-sup-menu");
        if (menu) menu.style.display = "block";
      }
    });

    document.addEventListener("wheel", function (e) {
      const menu = e.target.closest("#ts-po-sup-menu");
      if (menu) {
        e.preventDefault();
        const step = Math.sign(e.deltaY) * 36;
        menu.scrollTop += step;
      }
    }, { passive: false });

    document.addEventListener("change", function (e) {
      if (e.target && e.target.id === "ts-po-prod") {
        const p = getAllProductsSafe().find((x) => String(x.id) === String(e.target.value));
        const unitSel = document.getElementById("ts-po-unit");
        const costInp = document.getElementById("ts-po-cost");
        if (p && unitSel) unitSel.value = detectDefaultUnit(p.name, p.size);
        if (p && costInp && (!costInp.value || Number(costInp.value) === 0)) {
          costInp.value = String(Number(p.costPrice || 0) || 0);
        }
      }
    });

    document.addEventListener("click", function (e) {
      const optEl = e.target.closest(".ts-sup-opt");
      if (optEl) {
        const chosenName = optEl.getAttribute("data-sup-name") || "";
        const supInp = document.getElementById("ts-po-sup");
        const menu = document.getElementById("ts-po-sup-menu");
        if (supInp) supInp.value = chosenName;
        if (menu) menu.style.display = "none";
        return;
      }

      if (!e.target.closest("#ts-po-sup") && !e.target.closest("#ts-po-sup-menu")) {
        const menu = document.getElementById("ts-po-sup-menu");
        if (menu) menu.style.display = "none";
      }

      const toggleBtn = e.target.closest("#ts-toggle-new-sup");
      if (toggleBtn) {
        ensureContainer();
        const box = document.getElementById("ts-new-sup-box");
        if (box) {
          const isHidden = box.style.display === "none" || !box.style.display;
          box.style.display = isHidden ? "block" : "none";
          if (isHidden) document.getElementById("ts-new-sup-name")?.focus();
        }
        return;
      }

      const saveSupBtn = e.target.closest("#ts-save-new-sup-btn");
      if (saveSupBtn) {
        const nameVal = document.getElementById("ts-new-sup-name")?.value || "";
        const addrVal = document.getElementById("ts-new-sup-addr")?.value || "";
        const phoneVal = document.getElementById("ts-new-sup-phone")?.value || "";
        const msgEl = document.getElementById("ts-po-msg");

        if (!nameVal.trim()) {
          if (msgEl) {
            msgEl.textContent = "নতুন সাপ্লায়ারের নাম লিখুন।";
            msgEl.style.color = "#b91c1c";
          }
          return;
        }

        const saved = saveSupplierSafe(nameVal, addrVal, phoneVal);
        renderLowStockAndPO();
        const supInp = document.getElementById("ts-po-sup");
        if (supInp && saved) supInp.value = saved.name;
        if (document.getElementById("ts-new-sup-name")) document.getElementById("ts-new-sup-name").value = "";
        if (document.getElementById("ts-new-sup-addr")) document.getElementById("ts-new-sup-addr").value = "";
        if (document.getElementById("ts-new-sup-phone")) document.getElementById("ts-new-sup-phone").value = "";
        if (msgEl) {
          msgEl.textContent = `সাপ্লায়ার "${saved.name}" সেভ হয়েছে এবং সিলেক্ট করা হয়েছে।`;
          msgEl.style.color = "#15803d";
        }
        return;
      }

      if (e.target.closest("button, [role='tab'], .acc-tab-btn, .tab-btn")) {
        setTimeout(renderLowStockAndPO, 40);
      }
    });

    document.addEventListener("submit", function (e) {
      if (e.target && e.target.id === "ts-po-form") {
        e.preventDefault();
        const msgEl = document.getElementById("ts-po-msg");
        const prodId = document.getElementById("ts-po-prod")?.value || "";
        let supName = (document.getElementById("ts-po-sup")?.value || "").trim();
        const qty = parseFloat(document.getElementById("ts-po-qty")?.value || "0");
        const unit = (document.getElementById("ts-po-unit")?.value || "পিস (pcs)").trim();
        const unitCost = parseFloat(document.getElementById("ts-po-cost")?.value || "0");
        const note = (document.getElementById("ts-po-note")?.value || "").trim();

        const prod = getAllProductsSafe().find((x) => String(x.id) === String(prodId));
        if (!prod || !Number.isFinite(qty) || qty <= 0) {
          if (msgEl) {
            msgEl.textContent = "সঠিক পণ্য ও পরিমাণ দিন।";
            msgEl.style.color = "#b91c1c";
          }
          return;
        }

        const newName = (document.getElementById("ts-new-sup-name")?.value || "").trim();
        if (newName) {
          saveSupplierSafe(
            newName,
            document.getElementById("ts-new-sup-addr")?.value,
            document.getElementById("ts-new-sup-phone")?.value
          );
          supName = newName;
          document.getElementById("ts-po-sup").value = newName;
          ["ts-new-sup-name", "ts-new-sup-addr", "ts-new-sup-phone"].forEach((id) => {
            document.getElementById(id).value = "";
          });
        }

        const already = orderedDate(prod.name);
        if (already && !window.confirm(`"${prod.name}" ${already} তারিখে অর্ডার দেওয়া হয়েছে, এখনো ক্রয়ে আসেনি। আবার PO করবেন?`)) return;

        const supObj = getSuppliersSafe().find((s) => s.name.toLowerCase() === supName.toLowerCase()) || {
          name: supName || "সাধারণ সাপ্লায়ার",
          address: "",
          phone: ""
        };

        const cleanUnitCost = Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : 0;
        const pos = readList(PO_KEY);
        pos.unshift({
          id: "PO-" + Date.now(),
          date: new Date().toISOString().slice(0, 10),
          productId: prod.id,
          productName: prod.name,
          supplierName: supObj.name,
          supplierAddress: supObj.address,
          supplierPhone: supObj.phone,
          qty,
          unit,
          unitCost: cleanUnitCost,
          totalCost: Math.round(qty * cleanUnitCost),
          note,
          status: "pending"
        });
        writeList(PO_KEY, pos);

        document.getElementById("ts-po-qty").value = "";
        document.getElementById("ts-po-cost").value = "";
        document.getElementById("ts-po-note").value = "";
        if (msgEl) {
          msgEl.textContent = `PO তৈরি হয়েছে: ${prod.name} (${qty} ${unit}) — ${supObj.name}`;
          msgEl.style.color = "#15803d";
        }
        renderLowStockAndPO();
      }
    });
  }

  function initLowStockAndPO() {
    bindAllPOEvents();
    renderLowStockAndPO();
    if (typeof renderAll === "function" && !renderAll.__tsPoWrapped) {
      const origRenderAll = renderAll;
      renderAll = function () {
        origRenderAll();
        renderLowStockAndPO();
      };
      renderAll.__tsPoWrapped = true;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initLowStockAndPO);
  } else {
    initLowStockAndPO();
  }
})();
