/**
 * TownStore Accounts Module — Phase 3 & 4
 */
(function () {
  "use strict";

  const KEYS = {
    productsApp: "townstore_pos_products_v1",
    productsLegacy: "ts_products_v1",
    customers: "ts_customers_v1",
    sales: "ts_sales_v1",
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

  const PAYMENT_METHODS = [
    "হোম ডেলিভারি (পরে জানা যাবে / পেন্ডিং)",
    "ক্যাশ",
    "বিকাশ",
    "নগদ অ্যাপ",
    "ব্যাংক"
  ];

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
      const dedupKey = (cleanName || sku).toLowerCase();

      const candidate = {
        id: String(item.id || item.i || "p_" + (idx + 1)),
        sku: sku,
        name: finalName,
        size: cleanSize,
        brand: String(item.brand || "TownStore"),
        costPrice: toNumber(item.costPrice || item.cost_price || item.buyPrice || 0, 2),
        sellPrice: toNumber(item.sellPrice || item.sell_price || item.p || 0, 2),
        stock: toNumber(item.stock || item.st || 0, 3)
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
    const pm = String(s.paymentMethod || "").toLowerCase();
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

      const alreadyTracked = dues.some((d) => saleId && d.saleId === saleId);
      if (alreadyTracked) return;

      const custName = String(s.customerName || s.partyName || (s.customer && s.customer.n) || "হোম ডেলিভারি গ্রাহক").trim();
      const custPhone = cleanPhone(s.customerPhone || s.partyPhone || (s.customer && s.customer.ph) || "");
      const noteText = String(s.deliveryNote || s.address || s.note || (saleId ? "POS বিল #" + saleId : "হোম ডেলিভারি")).trim();

      dues.unshift({
        id: "DUE-POS-" + (saleId || Date.now()),
        saleId: saleId,
        date: String(s.date || todayISO()).slice(0, 10),
        partyType: "customer",
        partyName: custName,
        partyPhone: custPhone,
        direction: "receivable",
        deliveryType: "home_delivery",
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

  function updateLinkedPosSale(saleId, paidDelta, method, isFullSettled) {
    if (!saleId || !Array.isArray(sales)) return;
    const s = sales.find((item) => String(item.id || item.invoiceId || item.receiptNo || "") === String(saleId));
    if (!s) return;

    s.paymentMethod = method;
    const prevPaid = Math.max(0, toNumber(s.paidAmount || s.paid || 0, 2));
    const totalAmt = Math.max(0, toNumber(s.total || s.amount || 0, 2));
    const nextPaid = Math.min(totalAmt || (prevPaid + paidDelta), Math.round(prevPaid + paidDelta));
    s.paidAmount = nextPaid;
    s.dueAmount = Math.max(0, Math.round((totalAmt || nextPaid) - nextPaid));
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
    writeJSON(KEYS.sales, sales);
    writeJSON(KEYS.purchases, purchases);
    writeJSON(KEYS.expenses, expenses);
    writeJSON(KEYS.dues, dues);
    writeJSON(KEYS.bulkStock, bulkStockMap);

    if (window.TownStoreCloudSync && typeof window.TownStoreCloudSync.push === "function") {
      window.TownStoreCloudSync.push();
    }
  }

  function getPartyKey(name, phone) {
    const p = cleanPhone(phone);
    const n = String(name || "").trim().toLowerCase();
    if (p) return "ph:" + p;
    return "nm:" + n;
  }

  function findCustomerDueSummary(nameQuery, phoneQuery) {
    const cleanQPhone = cleanPhone(phoneQuery);
    const cleanQName = String(nameQuery || "").trim().toLowerCase();

    if (!cleanQPhone && !cleanQName) return null;

    const matchedDues = dues.filter((d) => {
      if (d.direction === "payable") return false;
      const bal = Math.max(0, toNumber(d.balance, 2));
      if (bal <= 0) return false;

      const dPhone = cleanPhone(d.partyPhone);
      const dName = String(d.partyName || "").trim().toLowerCase();

      if (cleanQPhone && dPhone && (dPhone === cleanQPhone || dPhone.includes(cleanQPhone) || cleanQPhone.includes(dPhone))) {
        return true;
      }
      if (cleanQName && dName && (dName === cleanQName || dName.includes(cleanQName))) {
        return true;
      }
      return false;
    });

    const totalFromDues = matchedDues.reduce((sum, d) => sum + Math.max(0, toNumber(d.balance, 2)), 0);

    let totalFromCustomers = 0;
    let displayName = nameQuery || "";
    let displayPhone = cleanQPhone || "";

    Object.keys(customers || {}).forEach((k) => {
      const c = customers[k];
      if (!c || typeof c !== "object") return;
      const cPhone = cleanPhone(c.ph || k);
      const cName = String(c.n || "").trim().toLowerCase();
      const cDue = Math.max(0, toNumber(c.due, 2));

      const matchPhone = cleanQPhone && cPhone && (cPhone === cleanQPhone || cPhone.includes(cleanQPhone));
      const matchName = cleanQName && cName && (cName === cleanQName || cName.includes(cleanQName));

      if (matchPhone || matchName) {
        if (cDue > totalFromCustomers) totalFromCustomers = cDue;
        if (!displayName && c.n) displayName = c.n;
        if (!displayPhone && cPhone) displayPhone = cPhone;
      }
    });

    if (!displayName && matchedDues[0]) displayName = matchedDues[0].partyName;
    if (!displayPhone && matchedDues[0]) displayPhone = cleanPhone(matchedDues[0].partyPhone);

    const totalDue = Math.max(totalFromDues, totalFromCustomers);
    return {
      name: displayName || nameQuery || "গ্রাহক",
      phone: displayPhone || cleanQPhone || "",
      totalDue: totalDue,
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

  function computeSummary(bounds) {
    const fPurchases = purchases.filter((x) => inRange(x.date, bounds));
    const fExpenses = expenses.filter((x) => inRange(x.date, bounds));
    const fSales = sales.filter((x) => inRange(x.date, bounds));

    const totalPurchase = fPurchases.reduce((sum, x) => sum + toNumber(x.totalCost, 2), 0);
    const totalExpense = fExpenses.reduce((sum, x) => sum + toNumber(x.amount, 2), 0);
    const totalSales = fSales.reduce((sum, x) => sum + toNumber(x.total || x.amount, 2), 0);

    let cogs = 0;
    fSales.forEach((s) => {
      if (typeof s.cogs === "number") {
        cogs += toNumber(s.cogs, 2);
      } else if (Array.isArray(s.items)) {
        s.items.forEach((it) => {
          const prod = products.find((p) => p.id === String(it.id) || p.name === it.n);
          const unitCost = toNumber(it.costPrice || (prod ? prod.costPrice : 0), 2);
          cogs += unitCost * toNumber(it.q, 3);
        });
      }
    });

    const netProfitLoss = totalSales - cogs - totalExpense;
    return {
      totalPurchase: totalPurchase,
      totalSales: totalSales,
      cogs: cogs,
      totalExpense: totalExpense,
      netProfitLoss: netProfitLoss,
      filteredPurchases: fPurchases,
      filteredExpenses: fExpenses,
      filteredSales: fSales
    };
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
      totalCost: totalCost,
      paidAmount: paid,
      dueAmount: dueAmt,
      note: String(opts.note || "").trim()
    };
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

  function settleDue(dueId, payAmount, paymentMethod) {
    const item = dues.find((d) => d.id === dueId);
    if (!item) return { ok: false, message: "বাকির হিসাব পাওয়া যায়নি।" };

    const pay = Math.min(item.balance, Math.max(0, toNumber(payAmount, 2)));
    if (pay <= 0) return { ok: false, message: "পরিশোধের পরিমাণ ০-এর বেশি হতে হবে।" };

    const method = String(paymentMethod || "ক্যাশ").trim();
    item.paid = Math.round((item.paid || 0) + pay);
    item.balance = Math.max(0, Math.round(item.amount - item.paid));
    item.status = item.balance <= 0 ? "paid" : "partial";
    item.paymentMethod = method;
    item.settledAt = todayISO();

    if (!Array.isArray(item.payments)) item.payments = [];
    item.payments.push({
      date: todayISO(),
      amount: pay,
      method: method
    });

    if (item.saleId) {
      updateLinkedPosSale(item.saleId, pay, method, item.balance <= 0);
    }

    if (item.partyType === "customer" && item.direction === "receivable") {
      const key = item.partyPhone || item.partyName;
      if (customers[key]) {
        customers[key].due = Math.max(0, Math.round((customers[key].due || 0) - pay));
      }
    }

    saveAccountsState();
    return { ok: true, item: item, paidNow: pay, method: method };
  }

  function settleCustomerTotalDue(partyKey, payAmount, paymentMethod) {
    const method = String(paymentMethod || "ক্যাশ").trim();
    const targetDues = dues
      .filter((d) => d.direction !== "payable" && toNumber(d.balance, 2) > 0 && getPartyKey(d.partyName, d.partyPhone) === partyKey)
      .slice()
      .reverse();

    const totalAvail = targetDues.reduce((s, d) => s + Math.max(0, toNumber(d.balance, 2)), 0);
    let remainingPay = Math.min(totalAvail, Math.max(0, toNumber(payAmount, 2)));
    if (remainingPay <= 0 || targetDues.length === 0) {
      return { ok: false, message: "পরিশোধের সঠিক টাকা লিখুন।" };
    }

    const actuallyPaid = remainingPay;
    let customerName = "";
    let customerPhone = "";

    targetDues.forEach((d) => {
      if (remainingPay <= 0) return;
      customerName = d.partyName || customerName;
      customerPhone = cleanPhone(d.partyPhone) || customerPhone;
      const curBal = Math.max(0, toNumber(d.balance, 2));
      const cut = Math.min(curBal, remainingPay);
      remainingPay = Math.max(0, Math.round(remainingPay - cut));

      d.paid = Math.round((d.paid || 0) + cut);
      d.balance = Math.max(0, Math.round(d.amount - d.paid));
      d.status = d.balance <= 0 ? "paid" : "partial";
      d.paymentMethod = method;
      d.settledAt = todayISO();

      if (!Array.isArray(d.payments)) d.payments = [];
      d.payments.push({
        date: todayISO(),
        amount: cut,
        method: method
      });

      if (d.saleId) {
        updateLinkedPosSale(d.saleId, cut, method, d.balance <= 0);
      }
    });

    const custKey = customerPhone || customerName;
    if (custKey && customers[custKey]) {
      customers[custKey].due = Math.max(0, Math.round((customers[custKey].due || 0) - actuallyPaid));
    }

    saveAccountsState();
    return {
      ok: true,
      paidNow: actuallyPaid,
      remainingDue: Math.max(0, Math.round(totalAvail - actuallyPaid)),
      method: method
    };
  }

  function applyBulkConversion(opts) {
    const prod = products.find((p) => p.id === String(opts.productId));
