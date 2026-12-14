/**
 * TownStore Shared Auth & Session Helper
 */
(function (window) {
  "use strict";

  const SESSION_KEY = "townstore_auth_session_v1";

  const USERS = {
    admin1: { password: "ChangeAdmin1@123", name: "Admin 1", role: "admin" },
    admin2: { password: "ChangeAdmin2@123", name: "Admin 2", role: "admin" },
    sales1: { password: "ChangeSales1@123", name: "Salesman 1", role: "salesman" },
    sales2: { password: "ChangeSales2@123", name: "Salesman 2", role: "salesman" },
    sales3: { password: "ChangeSales3@123", name: "Salesman 3", role: "salesman" }
  };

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

  function authenticate(userId, password) {
    const uid = String(userId || "").trim();
    const pass = String(password || "");
    const matched = USERS[uid];
    if (!matched || matched.password !== pass) {
      return null;
    }
    return {
      userId: uid,
      name: matched.name,
      role: matched.role
    };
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
