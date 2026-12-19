/**
 * TownStore POS Counter Logic (js/pos.js)
 */

(function () {
  const FALLBACK_PRODUCTS = [
    { id: "1", sku: "2000000000015", name: "দেশি মসুর ডাল", size: "৫০০ গ্রাম", sellPrice: 90, stock: 40, brand: "Kaya" },
    { id: "2", sku: "2000000000022", name: "দেশি মুগ ডাল", size: "৫০০ গ্রাম", sellPrice: 100, stock: 35, brand: "Kaya" },
    { id: "3", sku: "2000000000039", name: "পামপকিন সিড", size: "১৫০ গ্রাম", sellPrice: 150, stock: 12, brand: "Kaya" },
    { id: "4", sku: "2000000000046", name: "যবের আটা", size: "১ কেজি", sellPrice: 200, stock: 18, brand: "Kaya" },
    { id: "5", sku: "2000000000053", name: "জোয়ান", size: "৫০ গ্রাম", sellPrice: 40, stock: 60, brand: "Kaya" },
    { id: "6", sku: "2000000000060", name: "জিরা গুঁড়া", size: "১০০ গ্রাম", sellPrice: 150, stock: 22, brand: "Kaya" },
    { id: "7", sku: "2000000000077", name: "কালোজিরা", size: "১০০ গ্রাম", sellPrice: 80, stock: 30, brand: "Kaya" },
    { id: "8", sku: "2000000000084", name: "কাঁচা হলুদ গুঁড়া", size: "৭৫ গ্রাম", sellPrice: 190, stock: 14, brand: "Kaya" },
    { id: "9", sku: "2000000000091", name: "লাল চন্দন গুড়া", size: "৫০ গ্রাম", sellPrice: 150, stock: 9, brand: "Kaya" },
    { id: "10", sku: "2000000000107", name: "প্রাকৃতিক লুফা", size: "১টি", sellPrice: 50, stock: 25, brand: "Kaya" }
  ];

  function normalizeProducts(rawList) {
    if (!Array.isArray(rawList)) return [];
    const result = [];
    rawList.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const rawName = String(item.name ?? item.n ?? "").trim();
      const cleanName = rawName
        .replace(/\(\s*fd\s*ÏÈ\?iTI/gi, "(লাল চিড়া")
        .replace(/Û\s*ïd/g, "চিড়া")
        .replace(/f\?°°ld/g, "মুড়ি")
        .replace(/\(\s*Ç4\]/g, "(দুধ)")
        .replace(/\s+/g, " ")
        .trim();
      const sku = String(item.sku ?? item.b ?? item.barcode ?? item.code ?? "").trim();
      if (!rawName && !sku) return;
      if (/direct csv export/i.test(rawName) || /direct csv export/i.test(sku)) return;

      result.push({
        id: String(item.id ?? item.i ?? `p_${idx + 1}`),
        sku: sku,
        name: cleanName || `Product ${sku}`,
        size: String(item.size ?? item.s ?? "").trim(),
        costPrice: Number(item.costPrice ?? item.cost_price ?? item.buyPrice ?? 0) || 0,
        sellPrice: Number(item.sellPrice ?? item.sell_price ?? item.p ?? 0) || 0,
        stock: Number(item.stock ?? item.st ?? 0) || 0,
        brand: String(item.brand ?? "Kaya")
      });
    });
    return result;
  }

  function loadProducts() {
    try {
      if (typeof Storage !== "undefined" && typeof Storage.getProducts === "function") {
        const fromStorage = Storage.getProducts();
        if (Array.isArray(fromStorage) && fromStorage.length) {
          const norm = normalizeProducts(fromStorage);
          if (norm.length) return norm;
        }
      }
    } catch (e) {}

    try {
      const appList = JSON.parse(localStorage.getItem("townstore_pos_products_v1") || "null");
      if (Array.isArray(appList) && appList.length) {
        const norm = normalizeProducts(appList);
        if (norm.length) return norm;
      }
    } catch (e) {}

    try {
      const legacyList = JSON.parse(localStorage.getItem("ts_products_v1") || "null");
      if (Array.isArray(legacyList) && legacyList.length) {
        const norm = normalizeProducts(legacyList);
        if (norm.length) return norm;
      }
    } catch (e) {}

    return normalizeProducts(FALLBACK_PRODUCTS);
  }

  function saveProducts() {
    const forApp = P.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      size: p.size,
      brand: p.brand,
      costPrice: p.costPrice,
      sellPrice: p.sellPrice,
      stock: p.stock
    }));

    try {
      if (typeof Storage !== "undefined" && typeof Storage.saveProducts === "function") {
        Storage.saveProducts(forApp);
      }
    } catch (e) {}

    try { localStorage.setItem("townstore_pos_products_v1", JSON.stringify(forApp)); } catch (e) {}
    try {
      const forLegacy = P.map((p, i) => ({
        i: i + 1, n: p.name, s: p.size, p: p.sellPrice, st: p.stock, b: p.sku
      }));
      localStorage.setItem("ts_products_v1", JSON.stringify(forLegacy));
    } catch (e) {}
  }

  let P = loadProducts();
  window.P = P;

  let CU = {};
  try { CU = JSON.parse(localStorage.getItem("ts_customers_v1") || "{}"); } catch (e) {}
  function saveCU() { try { localStorage.setItem("ts_customers_v1", JSON.stringify(CU)); } catch (e) {} }

  const PM = {
    cash: "ক্যাশ",
    bkash: "বিকাশ",
    nagad: "নগদ অ্যাপ",
    card: "কার্ড",
    due: "বাকি",
    pending_delivery: "হোম ডেলিভারি (পরে জানা যাবে / Pending)"
  };

  function getActiveSalesmanMeta() {
    try {
      if (window.TownStoreAuth && typeof window.TownStoreAuth.getCurrentSalesmanMeta === "function") {
        return window.TownStoreAuth.getCurrentSalesmanMeta();
      }
      const rawSession = sessionStorage.getItem("townstore_auth_session_v1");
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        if (parsed && parsed.userId) {
          return {
            salesmanId: String(parsed.userId),
            salesmanName: String(parsed.name || parsed.userId),
            salesmanRole: String(parsed.role || "salesman")
          };
        }
      }
    } catch (e) {}
    return {
      salesmanId: "pos_counter",
      salesmanName: "POS Counter",
      salesmanRole: "unknown"
    };
  }

  function getNextInvoiceSeq() {
    const prefix = "TS-" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + "-";
    let maxSeq = 0;
    try {
      const existing = JSON.parse(localStorage.getItem("ts_sales_v1") || "[]");
      if (Array.isArray(existing)) {
        existing.forEach((s) => {
          const idStr = String((s && (s.id || s.invoiceId || s.receiptNo)) || "");
          if (idStr.startsWith(prefix)) {
            const numPart = parseInt(idStr.slice(prefix.length), 10);
            if (Number.isFinite(numPart) && numPart > maxSeq) {
              maxSeq = numPart;
            }
          }
        });
      }
    } catch (e) {}
    return maxSeq + 1;
  }

  const S = {
    cart: [],
    hl: "",
    m: "cash",
    ct: "retail",
    dm: "tk",
    dv: "",
    dc: "",
    paid: "",
    recv: "",
    snote: "",
    n: getNextInvoiceSeq(),
    manualHomeDelivery: false,
    splitEnabled: false,
    splitMethod2: "bkash",
    splitAmt2: "",
    manualSplitAmt2: false
  };

  const $ = (id) => document.getElementById(id);
  const bn = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  const tk = (n) => "৳ " + Math.round(Number(n || 0)).toLocaleString("en-US");
  const num = (v) => {
    const clean = String(v || "")
      .replace(/[০-৯]/g, (c) => "০১২৩৪৫৬৭৮৯".indexOf(c))
      .replace(/[^0-9.]/g, "");
    const parsed = parseFloat(clean);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const cleanPhone = (v) => String(v || "").replace(/[০-৯]/g, (c) => "০১২৩৪৫৬৭৮৯".indexOf(c)).replace(/\D/g, "");

  function isWeightProduct(p) {
    return /kg|কেজি|broiler|মুরগী|মুরগি|হাঁস/i.test(`${p.name || ""} ${p.size || ""}`);
  }

  function sortAlphabetically(list) {
    return [...list].sort((a, b) =>
      a.name.localeCompare(b.name, ["bn", "en"], { sensitivity: "base", numeric: true })
    );
  }

  let AC;
  function beep(ok) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const o = AC.createOscillator(), g = AC.createGain();
      o.frequency.value = ok ? 1500 : 220;
      o.type = ok ? "sine" : "square";
      g.gain.value = 0.12;
      o.connect(g); g.connect(AC.destination);
      o.start(); o.stop(AC.currentTime + (ok ? 0.07 : 0.35));
    } catch (e) {}
  }

  function say(t, err) {
    const m = $("msg");
    if (!m) return;
    m.textContent = t;
    m.className = "msg" + (err ? " err" : "");
  }

  function ud(l) {
    const s = String(l.d || "").trim().replace(/[০-৯]/g, (c) => "০১২৩৪৫৬৭৮৯".indexOf(c));
    const v = parseFloat(s) || 0;
    if (v < 0) return 0;
    return Math.min(l.p.sellPrice, /%$/.test(s) ? Math.round(l.p.sellPrice * Math.min(v, 100) / 100) : v);
  }

  function net(l) { return Math.max(0, l.p.sellPrice - ud(l)); }

  function getPayMode() {
    return $("pm")?.value || S.m || "cash";
  }

  function isCashPayment() {
    return getPayMode() === "cash";
  }

  function isDueMode() {
    return getPayMode() === "due";
  }

  function isPendingDeliveryMode() {
    return getPayMode() === "pending_delivery";
  }

  function isHomeDeliverySelected() {
    return ($("dtype")?.value || "counter") === "home_delivery";
  }

  function getDeliveryChargeAmount() {
    if (!isHomeDeliverySelected() && !isPendingDeliveryMode()) return 0;
    return Math.round(num(S.dc));
  }

  function getSplitDetails(netTotal) {
    const total = Math.max(0, Math.round(Number(netTotal || 0)));
    const m1 = getPayMode();
    const m2 = $("split-pm-2")?.value || S.splitMethod2 || "bkash";

    if (!S.splitEnabled || isDueMode()) {
      const amt1 = isDueMode()
        ? 0
        : (S.paid === "" ? total : Math.round(num(S.paid)));
      const splits = amt1 > 0 ? [{ method: m1, amount: amt1 }] : [];
      const summary = splits.length
        ? `${PM[m1] || m1} ${tk(amt1)}`
        : (PM[m1] || m1);
      return {
        enabled: false,
        m1,
        m2,
        amt1,
        amt2: 0,
        totalPaid: amt1,
        splits,
        summary
      };
    }

    const amt2 = Math.max(0, Math.round(num(S.splitAmt2)));
    const amt1 = S.paid === ""
      ? Math.max(0, total - amt2)
      : Math.max(0, Math.round(num(S.paid)));

    const splits = [];
    if (amt1 > 0) splits.push({ method: m1, amount: amt1 });
    if (amt2 > 0) splits.push({ method: m2, amount: amt2 });

    const totalPaid = amt1 + amt2;
    const summary = splits.length > 1
      ? `${PM[m1] || m1} ${tk(amt1)} + ${PM[m2] || m2} ${tk(amt2)}`
      : (splits.length === 1 ? `${PM[splits[0].method] || splits[0].method} ${tk(splits[0].amount)}` : `${PM[m1] || m1}`);

    return {
      enabled: true,
      m1,
      m2,
      amt1,
      amt2,
      totalPaid,
      splits,
      summary
    };
  }

  function isDueOrPartialPayment() {
    const c = calc();
    return isDueMode() || c.due > 0;
  }

  function isHomeDelivery() {
    return (isHomeDeliverySelected() && !isCashPayment() && !S.splitEnabled) || isPendingDeliveryMode();
  }

  function requiresCustomerDetails() {
    if (isCashPayment() && !S.splitEnabled && !isDueOrPartialPayment()) return false;
    return isHomeDeliverySelected() || isDueOrPartialPayment();
  }

  function calc() {
    let sub = 0;
    S.cart.forEach((l) => { sub += net(l) * l.q; });
    const v = num(S.dv);
    const d = S.dm === "pct" ? Math.round(sub * Math.min(v, 100) / 100) : Math.min(v, sub);
    const dc = getDeliveryChargeAmount();
    const T = Math.max(0, sub - d) + dc;
    const dueSelected = isDueMode();
    const pendingSelected = isPendingDeliveryMode();

    let paid = 0;
    let splitInfo = null;

    if (dueSelected) {
      paid = 0;
    } else if (S.splitEnabled) {
      splitInfo = getSplitDetails(T);
      paid = splitInfo.totalPaid;
    } else {
      paid = pendingSelected
        ? Math.min(num(S.paid), T)
        : (S.paid === "" ? T : Math.min(num(S.paid), T));
    }

    const rec = dueSelected
      ? 0
      : (S.recv === "" ? paid : num(S.recv));

    return {
      sub, d, dc, T, paid, rec, splitInfo,
      chg: dueSelected ? 0 : Math.max(0, rec - paid),
      due: dueSelected ? T : Math.max(0, T - paid),
      short: dueSelected ? 0 : Math.max(0, paid - rec)
    };
  }

  function getCustomerInfo() {
    const rawName = $("cu")?.value.trim() || "";
    const phone = cleanPhone($("cph")?.value || "");
    const addr = $("cad")?.value.trim() || "";
    const deliveryNote = $("dnote")?.value.trim() || "";
    const saleNote = $("snote")?.value.trim() || S.snote || "";
    const combinedNote = [saleNote, deliveryNote].filter(Boolean).join(" | ");
    const displayName = rawName || "Unknown / Anonymous";
    return { rawName, displayName, phone, addr, deliveryNote, saleNote, combinedNote };
  }

  function syncDuePaymentLock() {
    const pmEl = $("pm");
    if (!pmEl) return;
    Array.from(pmEl.options).forEach((opt) => {
      opt.disabled = false;
    });

    if (pmEl.value === "due" && S.splitEnabled) {
      S.splitEnabled = false;
      S.splitAmt2 = "";
      S.manualSplitAmt2 = false;
    }

    const lockPaidInputs = pmEl.value === "due";
    if ($("pd")) {
      $("pd").disabled = lockPaidInputs;
      if (lockPaidInputs) {
        S.paid = "0";
        $("pd").value = "0";
      } else if ($("pd").value === "0" && S.paid === "0") {
        S.paid = "";
        $("pd").value = "";
      }
    }
    if ($("rv")) {
      $("rv").disabled = lockPaidInputs;
      if (lockPaidInputs) {
        S.recv = "0";
        $("rv").value = "0";
      } else if ($("rv").value === "0" && S.recv === "0") {
        S.recv = "";
        $("rv").value = "";
      }
    }
  }

  function syncSplitUI(c) {
    const boxEl = $("split-pay-box");
    const bodyEl = $("split-pay-body");
    const toggleBtn = $("split-pay-toggle");
    const pm2El = $("split-pm-2");
    const amt2El = $("split-amt-2");
    const sumEl = $("split-pay-summary");
    const pdEl = $("pd");
    const rvEl = $("rv");

    if (!boxEl || !bodyEl || !toggleBtn) return;

    const dueSelected = isDueMode();
    boxEl.style.display = dueSelected ? "none" : "";

    if (!S.splitEnabled || dueSelected) {
      bodyEl.style.display = "none";
      toggleBtn.textContent = "+ ২য় মাধ্যম যোগ করুন";
      if (sumEl) sumEl.textContent = "";
      return;
    }

    bodyEl.style.display = "grid";
    toggleBtn.textContent = "− ২য় মাধ্যম বাদ দিন";

    if (pm2El && pm2El.value !== S.splitMethod2) {
      pm2El.value = S.splitMethod2;
    }

    const total = Math.max(0, Math.round(Number(c.T || 0)));
    if (!S.manualSplitAmt2 && S.splitAmt2 === "") {
      const autoHalf = Math.floor(total / 2);
      S.splitAmt2 = String(autoHalf);
    }

    const amt2 = Math.max(0, Math.round(num(S.splitAmt2)));
    const amt1 = Math.max(0, total - amt2);

    if (amt2El && document.activeElement !== amt2El) {
      amt2El.value = S.splitAmt2;
    }

    if (pdEl && document.activeElement !== pdEl) {
      S.paid = String(amt1);
      pdEl.value = String(amt1);
    }

    if (rvEl && document.activeElement !== rvEl && (S.recv === "" || num(S.recv) < amt1 + amt2)) {
      rvEl.value = String(amt1 + amt2);
    }

    const m1Name = PM[getPayMode()] || "১ম মাধ্যম";
    const m2Name = PM[S.splitMethod2] || "২য় মাধ্যম";
    if (sumEl) {
      sumEl.textContent = `${m1Name}: ${tk(amt1)} + ${m2Name}: ${tk(amt2)} = মোট পরিশোধ ${tk(amt1 + amt2)}`;
    }
  }

  window.ldisc = (id, v) => {
    const l = S.cart.find((x) => x.p.id === String(id));
    if (!l) return;
    l.d = v;
    draw();
    $("sc")?.focus();
  };

  window.put = (p, q) => {
    if (!p) return;
    const qty = Math.round((num(q) || 1) * 1000) / 1000;
    const l = S.cart.find((x) => x.p.id === p.id);
    const nextQty = Math.round(((l ? l.q : 0) + qty) * 1000) / 1000;
    if (nextQty > p.stock) {
      beep(false);
      say(`${p.name}: স্টকে আছে মাত্র ${bn(p.stock)}। এর বেশি বিক্রি করা যাবে না।`, true);
      return;
    }
    if (l) l.q = nextQty;
    else S.cart.push({ p, q: qty, d: "" });
    S.hl = p.id;
    beep(true);
    const unit = isWeightProduct(p) ? " kg" : "";
    say(`${p.name}${p.size ? " · " + p.size : ""} × ${bn(qty)}${unit} · ${tk(p.sellPrice)}`, false);
    draw();
  };

  function sug(t) {
    const q = String(t || "").trim().toLowerCase();
    if (!q) return [];
    const matched = P.filter((p) => {
      const n = String(p.name || "").trim().toLowerCase();
      const s = String(p.sku || "").trim().toLowerCase();
      return n.startsWith(q) || s === q;
    });

    const uniqueMatches = [];
    const seenKeys = new Set();
    for (const item of matched) {
      const key = String(item.name || item.sku || item.id).trim().toLowerCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        uniqueMatches.push(item);
      }
    }

    return sortAlphabetically(uniqueMatches).slice(0, 60);
  }

  window.scan = (raw) => {
    let s = String(raw || "").replace(/[\r\n]/g, "").trim().replace(/[০-৯]/g, (c) => "০১২৩৪৫৬৭৮৯".indexOf(c));
    let q = 1;
    const m = s.match(/^(\d+(?:\.\d+)?)\*(.+)$/);
    if (!s) return;
    if (m) { q = num(m[1]) || 1; s = m[2].trim(); }

    const needle = s.toLowerCase();
    let p = P.find((x) => String(x.sku || "").trim().toLowerCase() === needle);
    if (!p) p = sug(s)[0];
    if (!p) {
      p = P.find((x) =>
        String(x.name || "").toLowerCase().includes(needle) ||
        String(x.sku || "").toLowerCase().includes(needle)
      );
    }

    if (p) {
      put(p, q);
    } else {
      beep(false);
      say("এই বারকোড বা পণ্য পাওয়া যায়নি। আবার স্ক্যান করুন বা তালিকা থেকে বাছুন।", true);
    }
    if ($("sc")) $("sc").value = "";
    $("sug")?.classList.add("hide");
  };

  window.setq = (id, d) => {
    const l = S.cart.find((x) => x.p.id === String(id));
    if (!l) return;
    const step = isWeightProduct(l.p) ? d * 0.1 : d;
    const nextQ = Math.round((l.q + step) * 1000) / 1000;
    if (step > 0 && nextQ > l.p.stock) {
      beep(false);
      say(`${l.p.name}: স্টকে আছে মাত্র ${bn(l.p.stock)}`, true);
      return;
    }
    if (nextQ <= 0) S.cart = S.cart.filter((x) => x !== l);
    else l.q = nextQ;
    S.hl = "";
    draw();
    $("sc")?.focus();
  };

  window.setExactQ = (id, rawVal) => {
    const l = S.cart.find((x) => x.p.id === String(id));
    if (!l) return;
    const val = Math.round(num(rawVal) * 1000) / 1000;
    if (val <= 0) {
      S.cart = S.cart.filter((x) => x !== l);
    } else if (val > l.p.stock) {
      beep(false);
      say(`${l.p.name}: স্টকে আছে মাত্র ${bn(l.p.stock)}`, true);
      draw();
      return;
    } else {
      l.q = val;
    }
    S.hl = "";
    draw();
    $("sc")?.focus();
  };

  window.remItem = (id) => {
    const target = S.cart.find((x) => x.p.id === String(id));
    if (!target) return;
    S.cart = S.cart.filter((x) => x.p.id !== String(id));
    S.hl = "";
    say(`${target.p.name} তালিকা থেকে বাদ দেওয়া হয়েছে।`, false);
    draw();
    $("sc")?.focus();
  };

  function draw() {
    const rowsEl = $("rows");
    if (!rowsEl) return;
    rowsEl.innerHTML = S.cart.map((l, i) => {
      const p = l.p;
      const rem = Math.max(0, Math.round((p.stock - l.q) * 1000) / 1000);
      const metaParts = [p.size, p.sku].filter(Boolean).map(esc).join(" · ");
      const unitLabel = isWeightProduct(p) ? " kg" : "";
      return `<tr data-i="${esc(p.id)}" class="${S.hl === p.id ? "hl" : ""}">
        <td>${bn(i + 1)}</td>
        <td><b>${esc(p.name)}</b>${metaParts ? `<div style="color:var(--mu);font-size:13.5px">${metaParts}</div>` : ""}</td>
        <td class="nowrap"><span class="${rem <= 5 ? "lo" : ""}">${bn(rem)}${unitLabel}</span></td>
        <td class="r nowrap">${tk(p.sellPrice)}</td>
        <td class="r"><input class="dcin" type="text" tabindex="-1" inputmode="numeric" value="${esc(l.d || "")}" placeholder="৳ বা %" onchange="ldisc('${esc(p.id)}',this.value)" onkeydown="if(event.key==='Enter'){this.blur()}"></td>
        <td class="nowrap">
          <div class="q">
            <button type="button" tabindex="-1" onclick="setq('${esc(p.id)}',-1)">−</button>
            <input class="qin" type="text" inputmode="decimal" value="${bn(l.q)}" onchange="setExactQ('${esc(p.id)}',this.value)" onkeydown="if(event.key==='Enter'){this.blur()}" />
            <button type="button" tabindex="-1" onclick="setq('${esc(p.id)}',1)">+</button>
            ${unitLabel ? `<span class="qunit">${unitLabel.trim()}</span>` : ""}
          </div>
        </td>
        <td class="r"><b>${tk(net(l) * l.q)}</b></td>
        <td class="c"><button type="button" class="del-btn" tabindex="-1" title="পণ্যটি বাদ দিন" aria-label="${esc(p.name)} বাদ দিন" onclick="remItem('${esc(p.id)}')">✕</button></td>
      </tr>`;
    }).join("");
    $("emp")?.classList.toggle("hide", !!S.cart.length);
    const wrap = rowsEl.parentNode?.parentNode;
    if (wrap) wrap.scrollTop = wrap.scrollHeight;
    tots();
  }

  function tots() {
    syncDuePaymentLock();
    const c = calc();
    syncSplitUI(c);

    const cust = getCustomerInfo();
    const dueSelected = isDueMode();
    const homeDeliv = isHomeDelivery();
    const showDeliveryBox = isHomeDeliverySelected() || isPendingDeliveryMode();
    const reqDetails = requiresCustomerDetails();

    if ($("dtype") && isPendingDeliveryMode() && $("dtype").value !== "home_delivery") {
      $("dtype").value = "home_delivery";
    }

    $("dnote-wrap")?.classList.toggle("hide", !homeDeliv);
    $("dcharge-wrap")?.classList.toggle("hide", !showDeliveryBox);

    if ($("tt")) $("tt").textContent = tk(c.T);
    document.querySelectorAll("#ctg .chip").forEach((b) => b.setAttribute("aria-pressed", String(S.ct === b.dataset.v)));
    document.querySelectorAll("#dmg .chip").forEach((b) => b.setAttribute("aria-pressed", String(S.dm === b.dataset.v)));

    $("req-name-star")?.classList.toggle("hide", !reqDetails);
    $("req-phone-star")?.classList.toggle("hide", !reqDetails);
    $("req-addr-star")?.classList.toggle("hide", !reqDetails);

    if ($("pd")) $("pd").placeholder = dueSelected ? "0" : bn(c.T);
    if ($("rv")) $("rv").placeholder = bn(c.paid);
    if ($("rt")) $("rt").value = tk(c.chg);

    let h = "";
    const missingFields = [];
    if (reqDetails) {
      if (!cust.rawName) missingFields.push("নাম");
      if (!cust.phone) missingFields.push("ফোন নম্বর");
      if (!cust.addr) missingFields.push("ঠিকানা");
    }

    if (c.short) {
      h = `<div class="note bad">আরও ${tk(c.short)} কম আছে</div>`;
    } else if (c.T > 0 && c.due > 0 && !isPendingDeliveryMode()) {
      h = `<div class="note bad">বাকি থাকবে: ${tk(c.due)}</div>`;
    } else if (reqDetails && missingFields.length) {
      const reasonPrefix = isDueOrPartialPayment() ? "বাকীতে বিক্রির জন্য" : "হোম ডেলিভারির জন্য";
      h = `<div class="note bad">${reasonPrefix} ${missingFields.join(", ")} অবশ্যই পূরণ করুন</div>`;
    } else if (c.chg > 0) {
      h = `<div class="note">ফেরত দিন: ${tk(c.chg)}</div>`;
    } else if (c.dc > 0) {
      h = `<div class="note">পণ্য: ${tk(Math.max(0, c.sub - c.d))} + ডেলিভারি চার্জ: ${tk(c.dc)} = ${tk(c.T)}</div>`;
    }
    if ($("cg")) $("cg").innerHTML = h;

    const f = $("fin");
    if (f) {
      f.disabled = !S.cart.length || c.short > 0 || (reqDetails && missingFields.length > 0);
      f.textContent = (dueSelected || c.due > 0) ? "বাকি বিক্রয় সম্পন্ন করুন" : "বিক্রয় সম্পন্ন করুন";
    }
    if ($("can")) $("can").disabled = !S.cart.length;
  }

  function resetUI() {
    if ($("pd")) $("pd").value = "";
    if ($("rv")) $("rv").value = "";
    if ($("dv")) $("dv").value = "";
    if ($("dcharge")) $("dcharge").value = "";
    if ($("cu")) $("cu").value = "";
    if ($("cph")) $("cph").value = "";
    if ($("cad")) $("cad").value = "";
    if ($("dnote")) $("dnote").value = "";
    if ($("snote")) $("snote").value = "";
    if ($("split-amt-2")) $("split-amt-2").value = "";
    if ($("split-pm-2")) $("split-pm-2").value = "bkash";
    if ($("dtype")) $("dtype").value = "counter";
    if ($("pm")) {
      $("pm").disabled = false;
      $("pm").value = "cash";
    }
    $("dnote-wrap")?.classList.add("hide");
    $("dcharge-wrap")?.classList.add("hide");
    syncDuePaymentLock();
  }

  function invNo() {
    return "বিল নং TS-" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + "-" + ("00" + S.n).slice(-3);
  }

  function finish() {
    const c = calc();
    const cust = getCustomerInfo();
    const salesman = getActiveSalesmanMeta();
    const dueSelected = isDueMode();
    const homeDeliv = isHomeDelivery();
    const showDeliveryBox = isHomeDeliverySelected() || isPendingDeliveryMode();
    const deliveryCharge = showDeliveryBox ? Math.round(Number(c.dc || 0)) : 0;
    const reqDetails = requiresCustomerDetails();

    if (!S.cart.length || c.short > 0) return;
    if (reqDetails && (!cust.rawName || !cust.phone || !cust.addr)) {
      say(
        isDueOrPartialPayment()
          ? "বাকীতে পণ্য নিতে গ্রাহকের নাম, ফোন নম্বর এবং ঠিকানা অবশ্যই পূরণ করতে হবে।"
          : "হোম ডেলিভারির জন্য গ্রাহকের নাম, ফোন নম্বর এবং ঠিকানা অবশ্যই পূরণ করতে হবে।",
        true
      );
      return;
    }

    const saleItems = S.cart.map((l) => {
      const unitStr = isWeightProduct(l.p) ? "kg" : (l.p.size || "");
      const netPrice = net(l);
      const lineTotal = Math.round(netPrice * l.q * 100) / 100;
      return {
        id: l.p.id,
        sku: l.p.sku || "",
        name: l.p.name,
        n: l.p.name,
        size: l.p.size || "",
        unit: unitStr,
        costPrice: Number(l.p.costPrice || 0) || 0,
        listPrice: Number(l.p.sellPrice || 0),
        unitDiscount: ud(l),
        price: netPrice,
        p: netPrice,
        qty: l.q,
        q: l.q,
        lineTotal: lineTotal
      };
    });

    S.cart.forEach((l) => {
      const target = P.find((x) => x.id === l.p.id);
      if (target) target.stock = Math.max(0, Math.round((target.stock - l.q) * 1000) / 1000);
    });
    saveProducts();
    renderCatalog($("cat-search")?.value || "");

    const dueAmt = dueSelected ? Math.round(Number(c.T || 0)) : Math.round(Number(c.due || 0));
    const totalAmt = Math.round(Number(c.T || 0));
    const discountAmt = Math.round(Number(c.d || 0));
    const itemsTotalAmt = Math.max(0, totalAmt - deliveryCharge);
    const paidAmt = dueSelected ? 0 : Math.round(Number(c.paid || 0));
    const billNo = invNo().replace(/^বিল নং\s*/, "").trim();
    const todayStr = new Date().toISOString().slice(0, 10);
    const payMode = getPayMode();

    const splitDetails = getSplitDetails(totalAmt);
    const paymentSplits = dueSelected ? [] : splitDetails.splits;
    const paymentMethodLabel = dueSelected
      ? (PM[payMode] || payMode)
      : (S.splitEnabled && paymentSplits.length > 1 ? splitDetails.summary : (PM[payMode] || payMode));
    const receiptPayLabel = (!dueSelected && S.splitEnabled && paymentSplits.length > 1)
      ? splitDetails.summary
      : (PM[payMode] || "ক্যাশ");

    if (cust.phone || cust.rawName) {
      const key = cust.phone || cust.rawName;
      const prev = CU[key] || { k: 0, s: 0, due: 0 };
      CU[key] = {
        n: cust.rawName || prev.n || "Unknown / Anonymous",
        ph: cust.phone || prev.ph || "",
        a: cust.addr || prev.a || "",
        t: S.ct,
        k: (prev.k || 0) + 1,
        s: (prev.s || 0) + c.T,
        due: (prev.due || 0) + dueAmt
      };
      saveCU();
    }

    if (dueSelected || dueAmt > 0 || payMode === "pending_delivery") {
      let currentDues = [];
      try {
        currentDues = JSON.parse(localStorage.getItem("ts_dues_v1") || "[]");
        if (!Array.isArray(currentDues)) currentDues = [];
      } catch (e) {
        currentDues = [];
      }

      const logBalance = dueAmt > 0 ? dueAmt : (payMode === "pending_delivery" ? totalAmt : 0);
      const alreadyLogged = currentDues.some((d) => d && (d.refId === billNo || d.saleId === billNo));
      if (!alreadyLogged && logBalance > 0) {
        currentDues.unshift({
          id: "DUE-" + Date.now(),
          saleId: billNo,
          date: todayStr,
          partyType: "customer",
          partyName: cust.displayName,
          partyPhone: cust.phone || "",
          direction: "receivable",
          deliveryType: showDeliveryBox ? "home_delivery" : "counter",
          deliveryCharge: deliveryCharge,
          paymentMethod: paymentMethodLabel,
          amount: totalAmt,
          paid: paidAmt,
          balance: logBalance,
          refId: billNo,
          status: payMode === "pending_delivery" ? "pending_delivery" : "due",
          salesmanId: salesman.salesmanId,
          salesmanName: salesman.salesmanName,
          items: saleItems,
          note: cust.combinedNote || ((showDeliveryBox ? "হোম ডেলিভারি" : "POS বাকি বিক্রয়") + " (" + billNo + ")")
        });
        try {
          localStorage.setItem("ts_dues_v1", JSON.stringify(currentDues));
        } catch (e) {}
      }
    }

    try {
      const currentSales = JSON.parse(localStorage.getItem("ts_sales_v1") || "[]");
      const safeSales = Array.isArray(currentSales) ? currentSales : [];
      safeSales.unshift({
        id: billNo,
        date: todayStr,
        customer: cust.displayName,
        customerName: cust.displayName,
        phone: cust.phone || "",
        customerPhone: cust.phone || "",
        address: cust.addr || "",
        deliveryType: showDeliveryBox ? "home_delivery" : "counter",
        deliveryCharge: deliveryCharge,
        discount: discountAmt,
        itemsSubtotal: itemsTotalAmt,
        deliveryNote: cust.deliveryNote || "",
        note: cust.saleNote || "",
        combinedNote: cust.combinedNote || "",
        salesmanId: salesman.salesmanId,
        salesmanName: salesman.salesmanName,
        soldBy: salesman.salesmanName,
        userId: salesman.salesmanId,
        items: saleItems,
        total: totalAmt,
        paid: paidAmt,
        paidAmount: paidAmt,
        due: dueAmt,
        dueAmount: payMode === "pending_delivery" ? totalAmt : dueAmt,
        method: payMode,
        paymentMethod: paymentMethodLabel,
        paymentSplits: paymentSplits,
        paymentStatus: payMode === "pending_delivery" ? "pending_delivery" : (dueAmt > 0 ? "partial" : "paid")
      });
      localStorage.setItem("ts_sales_v1", JSON.stringify(safeSales));
    } catch (e) {}

    if (window.TownStoreAccounts && typeof window.TownStoreAccounts.reload === "function") {
      try { window.TownStoreAccounts.reload(); } catch (e) {}
    }

    const t = new Date();
    const custMetaHtml =
      (cust.phone ? `<div class="l"><span>ফোন</span><span>${esc(cust.phone)}</span></div>` : "") +
      (cust.addr ? `<div class="l"><span>ঠিকানা</span><span>${esc(cust.addr)}</span></div>` : "") +
      `<div class="l"><span>বিক্রেতা</span><span>${esc(salesman.salesmanName)} (${esc(salesman.salesmanId)})</span></div>` +
      (showDeliveryBox ? `<div class="l"><span>ডেলিভারি</span><span>${homeDeliv ? "হোম ডেলিভারি" : "শপ/কাউন্টার (ডেলিভারি চার্জসহ)"}</span></div>` : "") +
      (cust.combinedNote ? `<div class="l"><span>নোট</span><span>${esc(cust.combinedNote)}</span></div>` : "");
    const shopMetaHtml = `
      <div class="rc-shop-info">
        <div class="rc-shop-line">
          <svg class="rc-ico" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 14.5 9 2.5 2.5 0 0 1 12 11.5z"/>
          </svg>
          <span>H-11, R-12, Merul Badda, DIT project, Dhaka</span>
        </div>
        <div class="rc-shop-line">
          <svg class="rc-ico" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.62 10.79a15.053 15.053 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.24 1.01l-2.21 2.2z"/>
          </svg>
          <span>01720003870</span>
        </div>
      </div>`;

    if ($("rc")) {
      $("rc").innerHTML =
        `<div class="ok">বিক্রয় সম্পন্ন হয়েছে</div>
        <div class="rc-logo-wrap"><img src="images/townstore-logo.png" alt="TownStore" class="rc-logo" onerror="this.onerror=null;this.src='images/kaya-logo.png';" /></div>
        ${shopMetaHtml}
        <div class="l"><span>${invNo()}</span><span>${t.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</span></div>
        <div class="l"><span>গ্রাহক (${S.ct === "dealer" ? "ডিলার" : "খুচরা"})</span><span>${esc(cust.displayName)}</span></div>
        ${custMetaHtml}
        <hr>` +
        saleItems.map((x) => {
          const uLabel = x.unit ? " " + x.unit : "";
          return `<div class="l"><span>${esc(x.name)} × ${bn(x.qty)}${esc(uLabel)}</span><span>${tk(x.lineTotal)}</span></div>`;
        }).join("") +
        `<hr>` +
        (c.d ? `<div class="l"><span>ছাড়</span><span>− ${tk(c.d)}</span></div>` : "") +
        (deliveryCharge > 0 ? `<div class="l"><span>ডেলিভারি চার্জ</span><span>+ ${tk(deliveryCharge)}</span></div>` : "") +
        `<div class="l"><b>সর্বমোট</b><b>${tk(c.T)}</b></div>` +
        `<div class="l"><span>পরিশোধ · ${esc(receiptPayLabel)}</span><span>${tk(paidAmt)}</span></div>` +
        (c.chg ? `<div class="l"><span>ফেরত</span><span>${tk(c.chg)}</span></div>` : "") +
        (dueAmt ? `<div class="l"><b>বাকি</b><b>${tk(dueAmt)}</b></div>` : "") +
        `<hr><div class="l" style="justify-content:center">আবার আসবেন</div>
        <div class="acts">
          <button type="button" class="btn alt" onclick="window.tsPrintReceipt('${S.ct === "dealer" ? "a4" : "thermal"}')">${S.ct === "dealer" ? "A4 প্রিন্ট (ডিলার)" : "প্রিন্ট"}</button>
          ${S.ct === "dealer" ? `<button type="button" class="btn alt" onclick="window.tsPrintReceipt('thermal')">ছোট রসিদ</button>` : ""}
          <button type="button" class="btn" id="nw">নতুন বিক্রয় (Enter)</button>
        </div>`;
    }
    renderDealerA4(S.ct === "dealer" ? {
      items: saleItems, cust, salesman, billNo, t,
      totalAmt, paidAmt, dueAmt, discountAmt, deliveryCharge,
      payLabel: receiptPayLabel
    } : null);
    $("ov")?.classList.remove("hide");
    $("nw")?.focus();
    if ($("nw")) $("nw").onclick = fresh;
  }
    function renderDealerA4(d) {
    let box = document.getElementById("a4");
    if (!box) {
      box = document.createElement("div");
      box.id = "a4";
      box.className = "a4";
      document.body.appendChild(box);
    }
    if (!d) { box.innerHTML = ""; return; }

    const lineDisc = d.items.reduce((s, x) => s + (Number(x.unitDiscount) || 0) * (Number(x.qty) || 0), 0);
    const itemsSum = d.items.reduce((s, x) => s + (Number(x.lineTotal) || 0), 0);
    const totalSaved = Math.round(lineDisc + (d.discountAmt || 0));
    const dateStr = d.t.toLocaleDateString("en-GB");

    const rows = d.items.map((x, i) => {
      const list = x.listPrice || x.price;
      const sizePart = x.size && !String(x.name).includes(x.size) ? ` <small>(${esc(x.size)})</small>` : "";
      return `<tr>
        <td class="c">${i + 1}</td>
        <td>${esc(x.name)}${sizePart}</td>
        <td class="c">${bn(x.qty)}${x.unit ? " " + esc(x.unit) : ""}</td>
        <td class="n">${bn(list)}</td>
        <td class="n">${x.unitDiscount > 0 ? bn(x.unitDiscount) : "—"}</td>
        <td class="n">${bn(x.price)}</td>
        <td class="n">${bn(x.lineTotal)}</td>
      </tr>`;
    }).join("");

    const sumRow = (label, val, cls) =>
      `<tr class="${cls || ""}"><td colspan="6" class="r">${label}</td><td class="n">${val}</td></tr>`;

    box.innerHTML = `
      <div class="a4-head">
        <h1>ডিলার ইনভয়েস<small>Dealer Sales Invoice</small></h1>
        <img class="a4-logo" src="images/townstore-logo.png" alt="TownStore" onerror="this.onerror=null;this.src='images/kaya-logo.png';" />
      </div>
      <div class="a4-shop">H-11, R-12, Merul Badda, DIT project, Dhaka &nbsp;•&nbsp; 01720003870</div>
      <div class="a4-meta">
        <div><b>বিল নং</b><span>${esc(d.billNo)}</span></div>
        <div><b>তারিখ</b><span>${esc(dateStr)}</span></div>
        <div><b>ডিলারের নাম</b><span>${esc(d.cust.displayName)}</span></div>
        <div><b>ফোন</b><span>${esc(d.cust.phone || "—")}</span></div>
        <div class="full"><b>ঠিকানা</b><span>${esc(d.cust.addr || "—")}</span></div>
      </div>
      <table class="a4-table">
        <thead><tr>
          <th style="width:6%">ক্রমিক</th>
          <th>প্রোডাক্টের নাম</th>
          <th style="width:12%">পরিমাণ</th>
          <th style="width:12%">মূল দাম</th>
          <th style="width:10%">ছাড় (প্রতি)</th>
          <th style="width:13%">ছাড়ের পর দাম</th>
          <th style="width:14%">মোট দাম</th>
        </tr></thead>
        <tbody>
          ${rows}
          ${sumRow("পণ্যের মোট", tk(itemsSum))}
          ${d.discountAmt > 0 ? sumRow("অতিরিক্ত ছাড়", "− " + tk(d.discountAmt)) : ""}
          ${d.deliveryCharge > 0 ? sumRow("কুরিয়ার / ডেলিভারি চার্জ", "+ " + tk(d.deliveryCharge)) : ""}
          ${sumRow("সর্বমোট দাম (Total Price)", tk(d.totalAmt), "total")}
          ${sumRow("পরিশোধ · " + esc(d.payLabel), tk(d.paidAmt))}
          ${d.dueAmt > 0 ? sumRow("বাকি", tk(d.dueAmt), "due") : ""}
        </tbody>
      </table>
      ${totalSaved > 0 ? `<div class="a4-saved">এই বিলে আপনার মোট ছাড়: <b>${tk(totalSaved)}</b></div>` : ""}
      <div class="a4-sign"><div>ক্রেতার স্বাক্ষর</div><div>বিক্রেতার স্বাক্ষর (${esc(d.salesman.salesmanName)})</div></div>
      <div class="a4-thanks">ধন্যবাদ — TownStore, the store of life</div>`;
  }

  window.tsPrintReceipt = function (mode) {
    const root = document.documentElement;
    document.getElementById("ts-print-page")?.remove();
    const st = document.createElement("style");
    st.id = "ts-print-page";
    if (mode === "a4") {
      st.textContent = "@page { size: A4 portrait; margin: 10mm; }";
      root.classList.add("print-a4");
    } else {
      root.classList.remove("print-a4");
    }
    document.head.appendChild(st);
    const cleanup = () => {
      root.classList.remove("print-a4");
      st.remove();
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
  };
  function fresh() {
    S.cart = [];
    S.hl = "";
    S.dv = "";
    S.dc = "";
    S.dm = "tk";
    S.paid = "";
    S.recv = "";
    S.snote = "";
    S.m = "cash";
    S.ct = "retail";
    S.manualHomeDelivery = false;
    S.splitEnabled = false;
    S.splitMethod2 = "bkash";
    S.splitAmt2 = "";
    S.manualSplitAmt2 = false;
    S.n++;
    resetUI();
    $("ov")?.classList.add("hide");
    say("");
    if ($("inv")) $("inv").textContent = invNo();
    draw();
    $("sc")?.focus();
  }

  function cancel() {
    const b = $("can");
    if (!b || !S.cart.length) return;
    if (b.dataset.ask) {
      b.dataset.ask = "";
      b.textContent = "বাতিল করুন";
      fresh();
      return;
    }
    b.dataset.ask = "1";
    b.textContent = "নিশ্চিত? আবার চাপুন";
    setTimeout(() => { b.dataset.ask = ""; b.textContent = "বাতিল করুন"; }, 3000);
  }

  function renderCatalog(filterText = "") {
    const alphaEl = $("alpha-list");
    if (!alphaEl) return;
    const q = String(filterText || "").trim().toLowerCase();
    const sorted = sortAlphabetically(P);
    const list = q
      ? sorted.filter((p) => String(p.name || "").toLowerCase().includes(q) || String(p.sku || "").toLowerCase().includes(q))
      : sorted;

    if (!list.length) {
      alphaEl.innerHTML = `<span style="color:var(--mu);font-size:14px">কোনো পণ্য পাওয়া যায়নি</span>`;
      return;
    }

    alphaEl.innerHTML = list.map((p) => {
      const idx = P.indexOf(p);
      return `<button type="button" class="alpha-item" onclick="put(P[${idx}],1);document.getElementById('sc')?.focus()">
        <span>${esc(p.name)}</span>
        <span class="pr">${tk(p.sellPrice)}</span>
        <span class="st">(${bn(p.stock)})</span>
      </button>`;
    }).join("");
  }

  if ($("cat-search")) {
    $("cat-search").oninput = (e) => renderCatalog(e.target.value);
  }

  const sc = $("sc");
  const sugBox = $("sug");

  function updateScanDropdown() {
    if (!sc || !sugBox) return;
    const rawVal = sc.value.trim();
    const matchQty = rawVal.match(/^(\d+(?:\.\d+)?)\*(.+)$/);
    const qText = (matchQty ? matchQty[2] : rawVal).trim();
    const qtyToAdd = matchQty ? (num(matchQty[1]) || 1) : 1;
    if (!qText) {
      sugBox.classList.add("hide");
      sugBox.innerHTML = "";
      return;
    }

    const f = sug(qText);
    if (!f.length) {
      sugBox.innerHTML = `<div class="sug-empty">"${esc(qText)}" দিয়ে শুরু কোনো পণ্য পাওয়া যায়নি</div>`;
      sugBox.classList.remove("hide");
      return;
    }

    sugBox.innerHTML = f.map((p) => {
      const idx = P.indexOf(p);
      const sizePart = p.size ? ` · ${esc(p.size)}` : "";
      return `<button type="button" class="sug-item" data-pidx="${idx}" data-qty="${qtyToAdd}">
        <span><b>${esc(p.name)}</b>${sizePart} <small style="color:var(--mu)">(${esc(p.sku)}) · স্টক: ${bn(p.stock)}</small></span>
        <b>${tk(p.sellPrice)}</b>
      </button>`;
    }).join("");

    sugBox.classList.remove("hide");

    sugBox.querySelectorAll(".sug-item").forEach((btn) => {
      btn.addEventListener("mousedown", (ev) => {
        ev.preventDefault();
        const pidx = parseInt(btn.dataset.pidx, 10);
        const addQty = parseFloat(btn.dataset.qty) || 1;
        if (P[pidx]) put(P[pidx], addQty);
        sc.value = "";
        sugBox.classList.add("hide");
        sc.focus();
      });
    });
  }

  if (sc) {
    sc.addEventListener("input", updateScanDropdown);
    sc.addEventListener("focus", () => {
      if (sc.value.trim()) updateScanDropdown();
    });
    sc.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); scan(sc.value); }
      if (e.key === "Escape") { sc.value = ""; sugBox?.classList.add("hide"); }
    });
  }

  if ($("rv")) $("rv").oninput = function () { S.recv = this.value; tots(); };
  if ($("pd")) $("pd").oninput = function () { S.paid = this.value; tots(); };
  if ($("dv")) {
    $("dv").oninput = function () {
      S.dv = this.value;
      if (S.splitEnabled && !S.manualSplitAmt2) S.splitAmt2 = "";
      tots();
    };
  }
  if ($("dcharge")) {
    $("dcharge").oninput = function () {
      S.dc = this.value;
      if (S.splitEnabled && !S.manualSplitAmt2) S.splitAmt2 = "";
      tots();
    };
  }
  if ($("cu")) $("cu").oninput = tots;
  if ($("cph")) {
    $("cph").oninput = function () {
      const ph = cleanPhone(this.value);
      const known = CU[ph];
      if (known) {
        if ($("cu") && known.n) $("cu").value = known.n;
        if ($("cad") && known.a) $("cad").value = known.a;
        if (known.t && (known.t === "retail" || known.t === "dealer")) {
          S.ct = known.t;
        }
      }
      tots();
    };
  }
  if ($("cad")) $("cad").oninput = tots;
  if ($("dnote")) $("dnote").oninput = tots;
  if ($("snote")) $("snote").oninput = function () { S.snote = this.value; };

  if ($("split-pay-toggle")) {
    $("split-pay-toggle").onclick = function () {
      if (isDueMode()) return;
      S.splitEnabled = !S.splitEnabled;
      S.manualSplitAmt2 = false;
      S.paid = "";
      if (S.splitEnabled) {
        const c = calc();
        S.splitAmt2 = String(Math.floor(c.T / 2));
      } else {
        S.splitAmt2 = "";
      }
      tots();
    };
  }

  if ($("split-pm-2")) {
    $("split-pm-2").onchange = function () {
      S.splitMethod2 = this.value;
      tots();
    };
  }

  if ($("split-amt-2")) {
    $("split-amt-2").oninput = function () {
      S.manualSplitAmt2 = true;
      S.splitAmt2 = this.value;
      S.paid = "";
      tots();
    };
  }

  if ($("dtype")) {
    $("dtype").onchange = function () {
      S.manualHomeDelivery = this.value === "home_delivery";
      if (this.value === "counter" && $("pm")?.value === "pending_delivery") {
        $("pm").value = "cash";
        S.m = "cash";
      }
      tots();
      sc?.focus();
    };
  }
  if ($("pm")) {
    $("pm").onchange = function () {
      const nextVal = this.value;
      S.m = nextVal;

      if (nextVal !== "pending_delivery" && $("dtype")?.value === "home_delivery" && !S.manualHomeDelivery) {
        $("dtype").value = "counter";
      }

      if (nextVal === "due") {
        S.paid = "0";
        S.recv = "0";
        S.splitEnabled = false;
        S.splitAmt2 = "";
        S.manualSplitAmt2 = false;
        if ($("pd")) $("pd").value = "0";
        if ($("rv")) $("rv").value = "0";
      } else if (nextVal === "pending_delivery") {
        if (S.paid === "") {
          S.paid = "0";
          if ($("pd")) $("pd").value = "0";
        }
      }

      syncDuePaymentLock();
      tots();
      sc?.focus();
    };
  }

  document.querySelectorAll("#ctg .chip,#dmg .chip").forEach((b) => {
    b.onclick = () => {
      if (b.parentNode.id === "ctg") S.ct = b.dataset.v;
      else {
        S.dm = b.dataset.v;
        if (S.splitEnabled && !S.manualSplitAmt2) S.splitAmt2 = "";
      }
      tots();
      sc?.focus();
    };
  });

  [$("rv"), $("pd"), $("dv"), $("dcharge"), $("split-amt-2"), $("cu"), $("cph"), $("cad"), $("dnote"), $("snote")].forEach((el) => {
    if (!el) return;
    el.onkeydown = (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); sc?.focus(); }
    };
  });

  if ($("fin")) $("fin").onclick = finish;
  if ($("can")) $("can").onclick = cancel;

  document.addEventListener("keydown", (e) => {
    if ($("ov") && !$("ov").classList.contains("hide")) {
      if (e.key === "Enter") { e.preventDefault(); fresh(); }
      return;
    }
    const map = {
      F2: () => { sc?.focus(); sc?.select(); },
      F6: () => $("rv")?.focus(),
      F9: finish,
      F10: cancel
    };
    if (map[e.key]) { e.preventDefault(); map[e.key](); }
    else if (e.key === "Delete" && document.activeElement === sc && !sc.value && S.cart.length) {
      S.cart.pop(); S.hl = ""; draw();
    }
  });

  document.addEventListener("click", (e) => {
    if ($("ov") && !$("ov").classList.contains("hide")) return;
    if (!e.target.closest(".scan")) {
      sugBox?.classList.add("hide");
    }
    if (!e.target.closest("input,button,select,a")) sc?.focus();
  });

  if ($("dt")) $("dt").textContent = new Date().toLocaleDateString("en-US", { dateStyle: "medium" });
  if ($("inv")) $("inv").textContent = invNo();
  syncDuePaymentLock();
  renderCatalog();
  draw();
  sc?.focus();
})();
/* ===== Dealer A4 Invoice ===== */
#a4 { display: none; }

@media print {
  html:not(.print-a4) #a4 { display: none !important; }
  html.print-a4, html.print-a4 body {
    max-width: none !important;
    width: 100% !important;
    margin: 0 !important;
  }
  html.print-a4 .ov { display: none !important; }
  html.print-a4 #a4 { display: block !important; }
  html.print-a4 #a4 * {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}

.a4 { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 13px; line-height: 1.4; }
.a4-head { display: flex; justify-content: space-between; align-items: center; background: #1f4b7a; color: #fff; padding: 14px 18px; }
.a4-head h1 { font-size: 22px; margin: 0; }
.a4-head h1 small { display: block; font-size: 12px; font-weight: 500; opacity: .9; }
.a4-logo { height: 58px; background: #fff; padding: 4px 8px; border-radius: 6px; }
.a4-shop { text-align: center; font-size: 12px; padding: 6px 0; border-bottom: 1px solid #9fb2cc; }
.a4-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 28px; margin: 12px 0; }
.a4-meta div { display: flex; gap: 8px; }
.a4-meta .full { grid-column: 1 / -1; }
.a4-meta b { min-width: 90px; }
.a4-table { width: 100%; border-collapse: collapse; }
.a4-table thead { display: table-header-group; }
.a4-table tr { page-break-inside: avoid; }
.a4-table th { background: #2f5597; color: #fff; border: 1px solid #1f4b7a; padding: 7px 6px; font-weight: 600; text-align: center; }
.a4-table td { border: 1px solid #9fb2cc; padding: 6px 8px; }
.a4-table td.c { text-align: center; }
.a4-table td.n { text-align: right; white-space: nowrap; }
.a4-table td.r { text-align: right; font-weight: 600; }
.a4-table tr.total td { background: #dde6f3; font-weight: 700; font-size: 14px; }
.a4-table tr.due td { color: #b42318; font-weight: 700; }
.a4-saved { margin-top: 10px; padding: 8px 12px; border: 1px dashed #2f5597; color: #1f4b7a; }
.a4-sign { display: flex; justify-content: space-between; margin-top: 70px; }
.a4-sign div { border-top: 1px solid #333; min-width: 200px; text-align: center; padding-top: 4px; font-size: 12px; }
.a4-thanks { text-align: center; margin-top: 24px; font-size: 12px; color: #555; }
