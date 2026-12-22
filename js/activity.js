/* কে কোন কাজ করলেন তার হিসাব */
(function () {
  const KEY = 'ts_activity_v1';
  const read = () => {
    try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (_) { return []; }
  };
  const session = () => window.TownStoreAuth?.getSession?.() || null;

  // বক্সে লেখা নাম, না থাকলে লগইনের নাম (অন্য কেউ লগইন করলে নতুন করে শুরু)
  function operator() {
    const s = session();
    try {
      const saved = JSON.parse(sessionStorage.getItem('ts_operator') || 'null');
      if (saved && saved.user === s?.userId && saved.name) return saved.name;
    } catch (_) {}
    return s?.name || 'অজানা';
  }

  const row = (e) => [new Date(e.at).toLocaleString('bn-BD'), e.by + (e.login && e.login !== e.by ? ` (লগইন: ${e.login})` : ''),
    e.action, e.product || '', e.detail || '', e.stickers || ''];

  function render() {
    const body = document.getElementById('activity-body');
    if (!body) return;
    body.textContent = '';
    read().slice(0, 100).forEach((e) => {
      const tr = body.insertRow();
      row(e).forEach((v) => { tr.insertCell().textContent = v; });
    });
  }

  window.tsLog = function (action, product, detail, stickers) {
    try {
      const list = read();
      list.unshift({ at: new Date().toISOString(), by: operator(), login: session()?.name || '',
        action, product: product || '', detail: detail || '', stickers: stickers || 0 });
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, 3000)));
      render();
    } catch (err) { console.error('activity log:', err); }
  };

  document.addEventListener('DOMContentLoaded', () => {
    const box = document.getElementById('operator-name');
    const fill = () => { if (box) box.value = session() ? operator() : ''; };
    fill();
    box?.addEventListener('change', () => {
      sessionStorage.setItem('ts_operator', JSON.stringify({ user: session()?.userId, name: box.value.trim() }));
      fill();
    });
    document.getElementById('ts-login-form')?.addEventListener('submit', () => setTimeout(fill, 500));
    document.getElementById('activity-csv-btn')?.addEventListener('click', () => {
      const cell = (v) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
      const rows = [['সময়', 'নাম', 'কাজ', 'পণ্য', 'বিবরণ', 'স্টিকার'], ...read().map(row)];
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      a.download = 'townstore-activity.csv';
      a.click();
      URL.revokeObjectURL(a.href);
    });
    render();
  });
})();
