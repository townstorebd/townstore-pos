/**
 * TownStore Accounts Module — Phase 3 & 4
 * Storage persistence, bulk (g/ml/pcs) to packet/custom stock calculation,
 * Purchase, Expense & Due entries, KPI/P&L dashboard, and A4/Custom Print.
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

    const packetsCount = Math.floor(bulk.baseQty / pkt.baseQty);
    const remainderBaseQty =
      bulk.baseUnit === "pcs" || pkt.baseUnit === "pcs"
        ? toNumber(bulk.baseQty - packetsCount * pkt.baseQty, 3)
        : Math.max(0, bulk.baseQty - packetsCount * pkt.baseQty);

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
  let sales = [];
  let purchases = [];
  let expenses = [];
  let dues = [];
  let bulkStockMap = {};
  let activeRange = { mode: "today", from: todayISO(), to: todayISO() };

  /**
   * Convert broken Bijoy/ANSI legacy encoded Bangla strings into readable Unicode Bangla.
   */
  function fixLegacyBangla(str) {
    let s = String(str ?? "").trim();
    if (!s) return "";

    // Common OCR / corrupted Bijoy patterns in imported product lists
    const phraseMap = [
      [/Û\s*ïd|wPiv/g, "চিড়া"],
      [/\(\s*fd\s*ÏÈ\?iTI\s*\)|\(\s*jvj\s*wPiv\s*\)/gi, "(লাল চিড়া)"],
      [/f\?°°ld|gywo/g, "মুড়ি"],
      [/\(\s*Ç4\]|\(\s*`ya\s*\)/g, "(দুধ)"],
      [/\(DeshiJ/gi, "(Deshi)"],
      [/\[Deshi\]/gi, "(Deshi)"],
      [/\(RoastedJ/gi, "(Roasted)"],
      [/f1our/gi, "flour"],
      [/3igsaw/gi, "Jigsaw"],
      [/5O0gm/gi, "500gm"]
    ];
    phraseMap.forEach(([re, rep]) => {
      s = s.replace(re, rep);
    });

    // If Bijoy ASCII/Latin-1 artifacts remain, map common Bijoy characters to Unicode Bangla
    if (/[ÛÏÈ°Ç¢£¤¥¦§¨©ª«¬®¯±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ]/.test(s)) {
      const charMap = {
        "A": "অ", "Av": "আ", "B": "ই", "C": "ঈ", "D": "উ", "E": "ঊ", "F": "ঋ",
        "G": "এ", "H": "ঐ", "I": "ও", "J": "ঔ",
        "K": "ক", "L": "খ", "M": "গ", "N": "ঘ", "O": "ঙ",
        "P": "চ", "Q": "ছ", "R": "জ", "S": "ঝ", "T": "ঞ",
        "U": "ট", "V": "ঠ", "W": "ড", "X": "ঢ", "Y": "ণ",
        "Z": "ত", "_": "থ", "`": "দ", "a": "ধ", "b": "ন",
        "c": "প", "d": "ফ", "e": "ব", "f": "ভ", "g": "ম",
        "h": "য", "i": "র", "j": "ল", "k": "শ", "l": "ষ",
        "m": "স", "n": "হ", "o": "ড়", "p": "ঢ়", "q": "য়",
        "v": "া", "w": "ি", "x": "ী", "y": "ু", "z": "ূ",
        "‡": "ে", "†": "ে", "‰": "ৈ", "Š": "ৌ", "Ô": "‘", "Õ": "’",
        "Ò": "“", "Ó": "”", "&": "্", "„": "্র", "Ö": "্র", "¨": "্য"
      };
      // Reorder pre-base vowels (ি, ে, ৈ) before consonant
      s = s.replace(/([w‡†‰])([K-Znop])/g, "$2$1");
      s = s.replace(/[A-Za-z_`|‡†‰Š&„Ö¨wxyzv]/g, (ch) => charMap[ch] || ch);
    }

    return s.replace(/\s+/g, " ").trim();
  }

  function normalizeProducts(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => {
        const rawName = String(item.name ?? item.n ?? "").trim();
        const sku = String(item.sku ?? item.b ?? item.barcode ?? "").trim();
        if (!rawName && !sku) return null;
        const cleanName = fixLegacyBangla(rawName);
        const cleanSize = fixLegacyBangla(String(item.size ?? item.s ?? ""));
        return {
          id: String(item.id ?? item.i ?? `p_${idx + 1}`),
          sku,
          name: cleanName || `Product ${sku}`,
          size: cleanSize,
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
    if (products.length) saveProducts();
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

  // --- Date Filtering & P&L Math ---
  function getRangeBounds(mode, customFrom, customTo) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const today = `${y}-${m}-${d}`;

    if (mode === "monthly") {
      return { from: `${y}-${m}-01`, to: today };
    }
    if (mode === "yearly") {
      return { from: `${y}-01-01`, to: today };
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
    const totalSales = fSales.reduce((sum, x) => sum + toNumber(x.total ?? x.amount, 2), 0);

    // COGS: if sales items carry cost, sum it; otherwise approximate from sold items' product costPrice
    let cogs = 0;
    fSales.forEach((s) => {
      if (typeof s.cogs === "number") {
        cogs += toNumber(s.cogs, 2);
      } else if (Array.isArray(s.items)) {
        s.items.forEach((it) => {
          const prod = products.find((p) => p.id === String(it.id) || p.name === it.n);
          const unitCost = toNumber(it.costPrice ?? prod?.costPrice ?? 0, 2);
          cogs += unitCost * toNumber(it.q, 3);
        });
      }
    });

    const netProfitLoss = totalSales - cogs - totalExpense;
    return {
      totalPurchase,
      totalSales,
      cogs,
      totalExpense,
      netProfitLoss,
      filteredPurchases: fPurchases,
      filteredExpenses: fExpenses,
      filteredSales: fSales
    };
  }

  // --- Domain Actions ---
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
        direction: "payable",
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

  // --- UI Rendering (Matches accounts.html Mount IDs) ---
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

function resolveProductFromInput(inputVal) {
    const raw = String(inputVal || "").trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();

    // Exact label match: "Name (স্টক: ...)" or exact name / sku
    let found = products.find((p) => {
      const label = `${p.name} (স্টক: ${formatQty(p.stock)})`.toLowerCase();
      return label === lower || p.name.toLowerCase() === lower || p.sku.toLowerCase() === lower;
    });
    if (found) return found;

    // Partial match if user typed a few letters
    const stripped = raw.replace(/\s*\(স্টক:.*\)$/, "").trim().toLowerCase();
    found = products.find((p) => p.name.toLowerCase().startsWith(stripped));
    if (found) return found;

    return products.find((p) => p.name.toLowerCase().includes(stripped) || p.sku.toLowerCase().includes(stripped)) || null;
  }

  function renderPurchaseAndBulkMount() {
    const sortedProds = [...products].sort((a, b) =>
      a.name.localeCompare(b.name, ["bn", "en"], { sensitivity: "base", numeric: true })
    );

    const datalistOptions = sortedProds
      .map((p) => `<option value="${escapeHtml(p.name)} (স্টক: ${formatQty(p.stock)})">${escapeHtml(p.sku)}</option>`)
      .join("");

    const purRows = purchases.slice(0, 8).map((p) => `
      <tr>
        <td>${escapeHtml(p.date)}</td>
        <td><b>${escapeHtml(p.productName)}</b><div class="muted-sub">${escapeHtml(p.supplierName)}</div></td>
        <td>${formatQty(p.qty)}</td>
        <td>${formatMoney(p.totalCost)}</td>
        <td class="${p.dueAmount > 0 ? "neg-val" : "pos-val"}">${p.dueAmount > 0 ? "বাকি " + formatMoney(p.dueAmount) : "পেইড"}</td>
      </tr>
    `).join("") || `<tr><td colspan="5" class="empty-cell">কোনো ক্রয় এন্ট্রি নেই</td></tr>`;

    const bulkRows = Object.values(bulkStockMap).map((info) => `
      <tr>
        <td><b>${escapeHtml(info.productName)}</b></td>
        <td>${formatQty(info.lastPacketsCreated)}</td>
        <td>${formatQty(info.remainderBaseQty)} ${escapeHtml(info.baseUnit)}</td>
      </tr>
    `).join("") || `<tr><td colspan="3" class="empty-cell">বাল্ক কনভার্সন নেই</td></tr>`;

    renderMount("purchase-mount", `
      <datalist id="acc-product-list">${datalistOptions}</datalist>

      <form id="pur-form" class="acc-form-grid">
        <div class="acc-field">
          <label for="pur-date">তারিখ</label>
          <input id="pur-date" type="date" value="${todayISO()}" required />
        </div>
        <div class="acc-field">
          <label for="pur-prod-search">পণ্য (নাম বা অক্ষর লিখুন)</label>
          <input id="pur-prod-search" list="acc-product-list" type="text" autocomplete="off" placeholder="পণ্যের নাম লিখুন..." required />
        </div>
        <div class="acc-field">
          <label for="pur-qty">পরিমাণ</label>
          <input id="pur-qty" type="text" inputmode="decimal" placeholder="10 বা 1.5" required />
        </div>
        <div class="acc-field">
          <label for="pur-cost">ক্রয়দাম (৳)</label>
          <input id="pur-cost" type="text" inputmode="decimal" placeholder="0" required />
        </div>
        <div class="acc-field">
          <label for="pur-sup">সাপ্লায়ার</label>
          <input id="pur-sup" type="text" placeholder="ঐচ্ছিক" />
        </div>
        <div class="acc-field">
          <label for="pur-paid">পরিশোধ (৳)</label>
          <input id="pur-paid" type="text" inputmode="decimal" placeholder="বাকি থাকলে কম দিন" />
        </div>
        <div class="acc-field acc-span-full">
          <button type="submit" class="btn-sm">ক্রয় যুক্ত করুন</button>
          <span id="pur-msg" class="inline-msg"></span>
        </div>
      </form>

      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr><th>তারিখ</th><th>পণ্য</th><th>পরিমাণ</th><th>মোট</th><th>অবস্থা</th></tr>
          </thead>
          <tbody>${purRows}</tbody>
        </table>
      </div>

      <hr class="acc-divider" />
      <h3 class="acc-subhead">বাল্ক (g / ml / pcs) → প্যাকেট স্টক</h3>
      <form id="bulk-form" class="acc-form-grid">
        <div class="acc-field">
          <label for="bulk-prod-search">পণ্য (নাম বা অক্ষর লিখুন)</label>
          <input id="bulk-prod-search" list="acc-product-list" type="text" autocomplete="off" placeholder="পণ্যের নাম লিখুন..." required />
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
          <label for="pkt-size">প্যাকেট সাইজ</label>
          <input id="pkt-size" type="text" inputmode="decimal" placeholder="500 বা 1.24" required />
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
        <div class="acc-field acc-span-full">
          <button type="submit" class="btn-sm">প্যাকেট স্টকে যোগ করুন</button>
          <span id="bulk-preview" class="inline-msg"></span>
        </div>
      </form>
      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr><th>পণ্য</th><th>তৈরি প্যাকেট</th><th>অবশিষ্ট</th></tr>
          </thead>
          <tbody>${bulkRows}</tbody>
        </table>
      </div>
    `);

    $("pur-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const prod = resolveProductFromInput($("pur-prod-search")?.value);
      if (!prod) {
        if ($("pur-msg")) { $("pur-msg").textContent = "তালিকা থেকে সঠিক পণ্য নির্বাচন করুন।"; $("pur-msg").style.color = "var(--rd)"; }
        return;
      }
      const qty = toNumber($("pur-qty")?.value, 3);
      const unitCost = toNumber($("pur-cost")?.value, 2);
      const total = Math.round(qty * unitCost);
      const paidRaw = $("pur-paid")?.value;
      const paid = paidRaw === "" ? total : toNumber(paidRaw, 2);

      const res = addPurchase({
        date: $("pur-date")?.value,
        productId: prod.id,
        qty,
        unitCost,
        supplierName: $("pur-sup")?.value,
        paidAmount: paid
      });
      if (!res.ok) {
        if ($("pur-msg")) { $("pur-msg").textContent = res.message; $("pur-msg").style.color = "var(--rd)"; }
        return;
      }
      renderAll();
      if ($("pur-msg")) {
        $("pur-msg").textContent = `সংরক্ষিত: ${res.entry.productName} (+${formatQty(res.entry.qty)})`;
        $("pur-msg").style.color = "var(--gr)";
      }
    });

    const updateBulkPreview = () => {
      const r = calcBulkToPacket({
        bulkQty: $("bulk-qty")?.value,
        bulkUnit: $("bulk-unit")?.value,
        packetSize: $("pkt-size")?.value,
        packetUnit: $("pkt-unit")?.value
      });
      const el = $("bulk-preview");
      if (!el) return;
      if (r.packetsCount > 0) {
        el.textContent = `${formatQty(r.totalBaseQty)} ${r.baseUnit} → ${formatQty(r.packetsCount)} প্যাকেট (বাকি ${formatQty(r.remainderBaseQty)} ${r.baseUnit})`;
        el.style.color = "var(--gr)";
      } else {
        el.textContent = "";
      }
    };

    ["bulk-qty", "bulk-unit", "pkt-size", "pkt-unit"].forEach((id) => {
      $(id)?.addEventListener("input", updateBulkPreview);
      $(id)?.addEventListener("change", updateBulkPreview);
    });

    $("bulk-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const prod = resolveProductFromInput($("bulk-prod-search")?.value);
      if (!prod) {
        if ($("bulk-preview")) { $("bulk-preview").textContent = "তালিকা থেকে সঠিক পণ্য নির্বাচন করুন।"; $("bulk-preview").style.color = "var(--rd)"; }
        return;
      }
      const res = applyBulkConversion({
        productId: prod.id,
        bulkQty: $("bulk-qty")?.value,
        bulkUnit: $("bulk-unit")?.value,
        packetSize: $("pkt-size")?.value,
        packetUnit: $("pkt-unit")?.value,
        addPacketsToStock: true
      });
      if (!res.ok) {
        if ($("bulk-preview")) { $("bulk-preview").textContent = res.message; $("bulk-preview").style.color = "var(--rd)"; }
        return;
      }
      renderAll();
      if ($("bulk-preview")) {
        $("bulk-preview").textContent = `+${formatQty(res.result.packetsCount)} প্যাকেট যোগ হয়েছে (${res.product.name})`;
        $("bulk-preview").style.color = "var(--gr)";
      }
    });
  }

    const updateBulkPreview = () => {
      const r = calcBulkToPacket({
        bulkQty: $("bulk-qty")?.value,
        bulkUnit: $("bulk-unit")?.value,
        packetSize: $("pkt-size")?.value,
        packetUnit: $("pkt-unit")?.value
      });
      const el = $("bulk-preview");
      if (!el) return;
      if (r.packetsCount > 0) {
        el.textContent = `${formatQty(r.totalBaseQty)} ${r.baseUnit} → ${formatQty(r.packetsCount)} প্যাকেট (বাকি ${formatQty(r.remainderBaseQty)} ${r.baseUnit})`;
        el.style.color = "var(--gr)";
      } else {
        el.textContent = "";
      }
    };

    ["bulk-qty", "bulk-unit", "pkt-size", "pkt-unit"].forEach((id) => {
      $(id)?.addEventListener("input", updateBulkPreview);
      $(id)?.addEventListener("change", updateBulkPreview);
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
      if (!res.ok) {
        if ($("bulk-preview")) { $("bulk-preview").textContent = res.message; $("bulk-preview").style.color = "var(--rd)"; }
        return;
      }
      renderAll();
      if ($("bulk-preview")) {
        $("bulk-preview").textContent = `+${formatQty(res.result.packetsCount)} প্যাকেট যোগ হয়েছে (${res.product.name})`;
        $("bulk-preview").style.color = "var(--gr)";
      }
    });
  }

  function renderExpenseMount() {
    const catOptions = EXPENSE_CATEGORIES
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join("");

    const rowsHtml = expenses.slice(0, 12).map((ex) => `
      <tr>
        <td>${escapeHtml(ex.date)}</td>
        <td><b>${escapeHtml(ex.category)}</b>${ex.note ? `<div class="muted-sub">${escapeHtml(ex.note)}</div>` : ""}</td>
        <td>${escapeHtml(ex.paymentMethod)}</td>
        <td class="neg-val">${formatMoney(ex.amount)}</td>
      </tr>
    `).join("") || `<tr><td colspan="4" class="empty-cell">কোনো খরচ এন্ট্রি নেই</td></tr>`;

    renderMount("expense-mount", `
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
          <label for="exp-amt">টাকা (৳)</label>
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
        <div class="acc-field acc-span-2">
          <label for="exp-note">বিবরণ</label>
          <input id="exp-note" type="text" placeholder="ঐচ্ছিক নোট" />
        </div>
        <div class="acc-field acc-span-full">
          <button type="submit" class="btn-sm">খরচ যুক্ত করুন</button>
          <span id="exp-msg" class="inline-msg"></span>
        </div>
      </form>
      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr><th>তারিখ</th><th>খাত</th><th>মাধ্যম</th><th>খরচ</th></tr>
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
      if (!res.ok) {
        if ($("exp-msg")) { $("exp-msg").textContent = res.message; $("exp-msg").style.color = "var(--rd)"; }
        return;
      }
      renderAll();
      if ($("exp-msg")) {
        $("exp-msg").textContent = `খরচ যুক্ত হয়েছে: ${res.entry.category} (${formatMoney(res.entry.amount)})`;
        $("exp-msg").style.color = "var(--gr)";
      }
    });
  }

  function renderDueMount() {
    const rowsHtml = dues.slice(0, 12).map((d) => {
      const dirLabel = d.direction === "payable" ? "দেবো" : "পাবো";
      const settled = d.balance <= 0;
      return `
        <tr>
          <td>${escapeHtml(d.date)}</td>
          <td><b>${escapeHtml(d.partyName)}</b>${d.partyPhone ? `<div class="muted-sub">${escapeHtml(d.partyPhone)}</div>` : ""}</td>
          <td>${dirLabel}</td>
          <td class="${settled ? "pos-val" : "neg-val"}">${formatMoney(d.balance)}</td>
          <td>
            ${settled
              ? `<span class="pos-val">পেইড</span>`
              : `<button type="button" class="btn-sm outline" data-settle-id="${escapeHtml(d.id)}" data-bal="${d.balance}">পরিশোধ</button>`}
          </td>
        </tr>
      `;
    }).join("") || `<tr><td colspan="5" class="empty-cell">কোনো বাকির হিসাব নেই</td></tr>`;

    renderMount("due-mount", `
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
          <input id="due-name" type="text" placeholder="নাম লিখুন" required />
        </div>
        <div class="acc-field">
          <label for="due-phone">ফোন</label>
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
        <div class="acc-field acc-span-full">
          <button type="submit" class="btn-sm">বাকি যুক্ত করুন</button>
          <span id="due-msg" class="inline-msg"></span>
        </div>
      </form>
      <div class="acc-table-wrap">
        <table class="acc-table">
          <thead>
            <tr><th>তারিখ</th><th>নাম</th><th>হিসাব</th><th>বকেয়া</th><th>একশন</th></tr>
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
      if (!res.ok) {
        if ($("due-msg")) { $("due-msg").textContent = res.message; $("due-msg").style.color = "var(--rd)"; }
        return;
      }
      renderAll();
      if ($("due-msg")) {
        $("due-msg").textContent = `বাকি যুক্ত হয়েছে: ${res.entry.partyName} (${formatMoney(res.entry.balance)})`;
        $("due-msg").style.color = "var(--gr)";
      }
    });

    $("due-mount")?.querySelectorAll("[data-settle-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-settle-id");
        const bal = toNumber(btn.getAttribute("data-bal"), 2);
        const inputAmt = prompt(`পরিশোধের পরিমাণ লিখুন (সর্বোচ্চ ${bal} ৳):`, String(bal));
        if (inputAmt === null) return;
        const res = settleDue(id, inputAmt);
        if (!res.ok) {
          if ($("due-msg")) { $("due-msg").textContent = res.message; $("due-msg").style.color = "var(--rd)"; }
          return;
        }
        renderAll();
        if ($("due-msg")) {
          $("due-msg").textContent = `বাকি আপডেট হয়েছে। অবশিষ্ট: ${formatMoney(res.item.balance)}`;
          $("due-msg").style.color = "var(--gr)";
        }
      });
    });
  }

  function renderPnlMount() {
    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const sum = computeSummary(bounds);

    renderMount("pnl-mount", `
      <div class="pnl-summary">
        <div class="pnl-line"><span>মেয়াদ</span><b>${escapeHtml(bounds.from)} → ${escapeHtml(bounds.to)}</b></div>
        <div class="pnl-line"><span>মোট বিক্রয় (Revenue)</span><b>${formatBDT(sum.totalSales)}</b></div>
        <div class="pnl-line"><span>বিক্রিত পণ্যের খরচ (COGS)</span><span>− ${formatBDT(sum.cogs)}</span></div>
        <div class="pnl-line"><span>মোট পরিচালন খরচ (Expenses)</span><span>− ${formatBDT(sum.totalExpense)}</span></div>
        <hr class="acc-divider" />
        <div class="pnl-line pnl-total">
          <span>নিট লাভ / ক্ষতি (Net Profit / Loss)</span>
          <b class="${sum.netProfitLoss > 0 ? "pos-val" : (sum.netProfitLoss < 0 ? "neg-val" : "")}">${formatBDT(sum.netProfitLoss)}</b>
        </div>
      </div>
    `);
  }

  function buildPrintableReport(modeLabel = "A4 Statement") {
    const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
    const sum = computeSummary(bounds);

    if ($("print-title")) $("print-title").textContent = `TownStore — ${modeLabel}`;
    if ($("print-meta")) {
      $("print-meta").textContent = `Period: ${bounds.from} to ${bounds.to} | Generated: ${new Date().toLocaleString("en-US")}`;
    }

    const expRows = sum.filteredExpenses.map((e) =>
      `<tr><td>${escapeHtml(e.date)}</td><td>${escapeHtml(e.category)}</td><td>${escapeHtml(e.note || "-")}</td><td style="text-align:right">${formatBDT(e.amount)}</td></tr>`
    ).join("") || `<tr><td colspan="4" style="text-align:center">No expenses in selected period</td></tr>`;

    if ($("print-body")) {
      $("print-body").innerHTML = `
        <table class="print-table">
          <tbody>
            <tr><td><b>Total Sales (Revenue)</b></td><td style="text-align:right"><b>${formatBDT(sum.totalSales)}</b></td></tr>
            <tr><td><b>Cost of Goods Sold (COGS)</b></td><td style="text-align:right">${formatBDT(sum.cogs)}</td></tr>
            <tr><td><b>Total Expenses</b></td><td style="text-align:right">${formatBDT(sum.totalExpense)}</td></tr>
            <tr><td><b>Total Purchase</b></td><td style="text-align:right">${formatBDT(sum.totalPurchase)}</td></tr>
            <tr><td><b>Net Profit / Loss</b></td><td style="text-align:right"><b>${formatBDT(sum.netProfitLoss)}</b></td></tr>
          </tbody>
        </table>
        <h3 style="margin:14px 0 6px">Expense Breakdown</h3>
        <table class="print-table">
          <thead>
            <tr><th>Date</th><th>Category</th><th>Note</th><th style="text-align:right">Amount</th></tr>
          </thead>
          <tbody>${expRows}</tbody>
        </table>
      `;
    }

    $("print-sheet")?.setAttribute("aria-hidden", "false");
    window.print();
  }

  function bindControls() {
    document.querySelectorAll(".filter-bar .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll(".filter-bar .chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
        chip.setAttribute("aria-pressed", "true");
        const txt = chip.textContent.toLowerCase();
        if (txt.includes("monthly")) activeRange.mode = "monthly";
        else if (txt.includes("yearly")) activeRange.mode = "yearly";
        else if (txt.includes("custom")) activeRange.mode = "custom";
        else activeRange.mode = "today";

        const bounds = getRangeBounds(activeRange.mode, activeRange.from, activeRange.to);
        activeRange.from = bounds.from;
        activeRange.to = bounds.to;

        const dates = document.querySelectorAll('.filter-bar input[type="date"]');
        if (dates[0]) dates[0].value = activeRange.from;
        if (dates[1]) dates[1].value = activeRange.to;

        updateKPIs();
        renderPnlMount();
      });
    });

    const dateInputs = document.querySelectorAll('.filter-bar input[type="date"]');
    if (dateInputs[0]) dateInputs[0].value = activeRange.from;
    if (dateInputs[1]) dateInputs[1].value = activeRange.to;

    document.querySelectorAll(".filter-bar button").forEach((btn) => {
      const label = btn.textContent.trim().toLowerCase();
      if (label === "apply") {
        btn.addEventListener("click", () => {
          activeRange.mode = "custom";
          activeRange.from = dateInputs[0]?.value || todayISO();
          activeRange.to = dateInputs[1]?.value || activeRange.from;
          updateKPIs();
          renderPnlMount();
        });
      } else if (label.includes("print a4")) {
        btn.addEventListener("click", () => buildPrintableReport("A4 Financial & P&L Statement"));
      } else if (label.includes("custom print")) {
        btn.addEventListener("click", () => buildPrintableReport("Custom Financial Statement"));
      }
    });
  }

  function renderAll() {
    updateKPIs();
    renderPurchaseAndBulkMount();
    renderExpenseMount();
    renderDueMount();
    renderPnlMount();
  }

  window.TownStoreAccounts = {
    keys: KEYS,
    getState: () => ({ products, customers, sales, purchases, expenses, dues, bulkStockMap }),
    reload: () => {
      loadAllState();
      renderAll();
    },
    toBaseUnits,
    calcBulkToPacket,
    applyBulkConversion,
    addPurchase,
    addExpense,
    addDue,
    settleDue,
    formatMoney,
    formatBDT,
    formatQty
  };

  document.addEventListener("DOMContentLoaded", () => {
    loadAllState();
    bindControls();
    renderAll();
  });
})();
