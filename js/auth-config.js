/**
 * TownStore Shared Auth & Session Helper
 */
(function (window) {
  "use strict";

  const SESSION_KEY = "townstore_auth_session_v1";

 const USERS = {
  Saiful:   { hash: "a6284b1ea9c8a7a99a261662f86a511b1ec0c25e421cd8d58bab4d3000861806", name: "Saiful",   role: "admin" },
  Iftekhar: { hash: "Iftekhar@021985", name: "Iftekhar", role: "admin" },
  Mahmud:   { hash: "Mahmud@123456", name: "Mahmud",   role: "admin" },
  Monoar:   { hash: "Monoar@111988", name: "Monoar",   role: "salesman" }
};

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

  function getSession() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    } catch (_) {
      return null;
    }
  }

  function setSession(userObj) {
    if (!userObj || !userObj.userId || !userObj.role) return;
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        userId: String(userObj.userId).trim(),
        name: String(userObj.name || userObj.userId).trim(),
        role: String(userObj.role).trim(),
        loggedInAt: Date.now()
      })
    );
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  async function authenticate(userId, password) {
  const uid = String(userId || "").trim();
  const matched = USERS[uid];
  if (!matched) return null;
  const h = await sha256("townstore:" + uid + ":" + String(password || ""));
  if (h !== matched.hash) return null;
  return { userId: uid, name: matched.name, role: matched.role };
}

  function getCurrentSalesmanMeta() {
    const s = getSession();
    if (!s || !s.userId) {
      return {
        salesmanId: "pos_counter",
        salesmanName: "POS Counter",
        salesmanRole: "unknown"
      };
    }
    return {
      salesmanId: s.userId,
      salesmanName: s.name || s.userId,
      salesmanRole: s.role || "salesman"
    };
  }

  window.TownStoreAuth = {
    sessionKey: SESSION_KEY,
    users: USERS,
    getSession: getSession,
    setSession: setSession,
    clearSession: clearSession,
    authenticate: authenticate,
    getCurrentSalesmanMeta: getCurrentSalesmanMeta
  };
})(window);
