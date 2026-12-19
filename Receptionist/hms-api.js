(function (global) {
  "use strict";

  const TOKEN_KEY = "oakhaven.accessToken";
  const REFRESH_KEY = "oakhaven.refreshToken";
  const API_BASE = String(global.HMS_API_BASE_URL || "/api/v1").replace(/\/$/, "");

  class ApiError extends Error {
    constructor(message, status, code, fields = {}) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code;
      this.fields = fields;
    }
  }

  function storeSession(session) {
    sessionStorage.setItem(TOKEN_KEY, session.accessToken);
    sessionStorage.setItem(REFRESH_KEY, session.refreshToken);
    sessionStorage.setItem("role", session.role || "");
    sessionStorage.setItem("staff", JSON.stringify(session.user || {}));
  }

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem("role");
    sessionStorage.removeItem("staff");
  }

  async function request(path, options = {}, retry = true) {
    const headers = {
      Accept: "application/json",
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(options.headers || {}),
    };
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (token && !options.public) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      credentials: "same-origin",
    });
    const result = await response.json().catch(() => null);
    if (response.status === 401 && retry && path !== "/auth/session") {
      const refreshToken = sessionStorage.getItem(REFRESH_KEY);
      if (refreshToken) {
        try {
          const renewed = await request("/auth/refresh", {
            method: "POST",
            body: JSON.stringify({ refreshToken }),
            public: true,
          }, false);
          sessionStorage.setItem(TOKEN_KEY, renewed.accessToken);
          sessionStorage.setItem(REFRESH_KEY, renewed.refreshToken);
          return request(path, options, false);
        } catch {
          clearSession();
        }
      } else {
        clearSession();
      }
    }
    if (!response.ok) {
      throw new ApiError(
        result?.error?.message || `API request failed (${response.status}).`,
        response.status,
        result?.error?.code || "request_failed",
        result?.error?.fields || {}
      );
    }
    return result;
  }

  const json = (method, body, headers = {}) => ({
    method,
    headers,
    body: JSON.stringify(body),
  });
  const idempotencyHeaders = () => ({
    "Idempotency-Key": global.crypto?.randomUUID
      ? global.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  });

  const api = {
    ApiError,
    enabled: () => global.HMS_API_ENABLED === true,
    request,
    session: {
      async signIn(email, password) {
        const result = await request("/auth/session", {
          ...json("POST", { email, password }),
          public: true,
        }, false);
        storeSession(result);
        return result;
      },
      async signOut() {
        clearSession();
        global.location.href = "../Login/login.html";
      },
      clear: clearSession,
      token: () => sessionStorage.getItem(TOKEN_KEY),
    },
    getGuests: async (query = "") => {
      const result = await request(`/guests${query ? `?q=${encodeURIComponent(query)}` : ""}`);
      return result.guests.map((guest) => ({
        id: guest.id,
        firstName: guest.first_name,
        lastName: guest.last_name,
        phone: guest.phone,
        guestEmail: guest.email,
        birthDate: guest.birth_date,
        loyalty: 0,
      }));
    },
    getReservations: async (filters = {}) => {
      const params = new URLSearchParams(filters);
      const result = await request(`/reservations${params.size ? `?${params}` : ""}`);
      return result.reservations;
    },
    createReservation: (data) => request("/reservations", {
      ...json("POST", data, idempotencyHeaders()),
    }),
    paymentQuote: (reservationId, serviceOnly = false) => request(
      `/reservations/${encodeURIComponent(reservationId)}/payments/quote?serviceOnly=${serviceOnly}`
    ),
    cashPayment: (reservationId, amountCents, serviceOnly = false) => request(
      `/reservations/${encodeURIComponent(reservationId)}/payments/cash`,
      { ...json("POST", { amountCents, serviceOnly }, idempotencyHeaders()) }
    ),
    createPayMongoCheckout: (reservationId, serviceOnly = false) => request(
      `/reservations/${encodeURIComponent(reservationId)}/payments/paymongo/checkout-sessions`,
      { ...json("POST", { serviceOnly }, idempotencyHeaders()) }
    ),
    getPayMongoStatus: (checkoutId) => request(
      `/payments/paymongo/checkout-sessions/${encodeURIComponent(checkoutId)}`
    ),
    checkIn: (id) => request(`/reservations/${encodeURIComponent(id)}/check-in`, { method: "POST" }),
    checkOut: (id) => request(`/reservations/${encodeURIComponent(id)}/check-out`, { method: "POST" }),
    transfer: (id, toRoom, reason) => request(
      `/reservations/${encodeURIComponent(id)}/transfer`,
      json("POST", { toRoom, reason })
    ),
    extend: (id, nights, reason) => request(
      `/reservations/${encodeURIComponent(id)}/extend`,
      json("POST", { nights, reason })
    ),
    cancelReservation: (id, reason) => request(
      `/reservations/${encodeURIComponent(id)}/cancel`,
      json("POST", { reason })
    ),
    getServiceCatalog: async () => (await request("/services")).services,
    getServiceRequests: async (id) => (await request(`/reservations/${encodeURIComponent(id)}/services`)).serviceRequests,
    addServices: (id, items, note = "") => request(
      `/reservations/${encodeURIComponent(id)}/services`,
      { ...json("POST", { items, note }, idempotencyHeaders()) }
    ),
    removeService: (id, serviceId) => request(
      `/reservations/${encodeURIComponent(id)}/services/${encodeURIComponent(serviceId)}`,
      { method: "DELETE" }
    ),
    getDashboard: () => request("/dashboard/front-desk"),
    getAvailability: (checkIn, checkOut) => request(
      `/rooms/availability?${new URLSearchParams({ checkIn, checkOut })}`
    ),
  };

  global.HMSApi = Object.freeze(api);

  if (api.enabled() && !sessionStorage.getItem(TOKEN_KEY) &&
      !global.location.pathname.toLowerCase().includes("/login/")) {
    global.location.replace("../Login/login.html");
  }
})(window);
