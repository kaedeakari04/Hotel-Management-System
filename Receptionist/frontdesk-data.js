/* frontdesk-data.js
   Data + business rules for Check-in, Room Transfer and Check-out.

   RIGHT NOW this stores everything in localStorage with seed data, so both pages
   work on their own. When your real data source is ready (database / API /
   your existing reservation.js store), replace ONLY the functions in the
   "STORAGE" block and keep the public API at the bottom the same - the pages
   will keep working unchanged. */

(function () {
  "use strict";

  /* ---------- date helpers ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const addDays = (s, n) => {
    const d = new Date(s + "T00:00:00");
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  const fmt = (s) =>
    new Date(s + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const nightsBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

  const TYPE_LABEL = {
    "Executive Club": "Executive Club Signature Room",
    "1-BR Suite": "One Bedroom Signature Suite",
    "2-BR Suite": "Two Bedroom Signature Suite",
  };
  const CHECK_IN_TIME = "2:00 PM";
  const CHECK_OUT_TIME = "12:00 PM";

  /* ---------- money ---------- */
  const money = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const RATE_FACTOR = 6499.9 / 5851.62; // "Dream Vacation" plan, same as the reservation page
  const RATES = {
    "Executive Club": 6499.9,
    "1-BR Suite": money(9632.85 * RATE_FACTOR),
    "2-BR Suite": money(13233.8 * RATE_FACTOR),
  };
  /* Same bill rules as the Reservation page: loyalty off the room, 10% service, 12% VAT. */
  function stayCharge(rate, nights, loyalty = 0, extra = 0) {
    const room = money(rate * nights);
    const disc = money(room * loyalty);
    const net = money(room - disc + extra);
    const service = money(net * 0.1);
    const vat = money((net + service) * 0.12);
    return { rate, nights, room, loyalty: disc, loyaltyPct: loyalty, extra, net, service, vat, total: money(net + service + vat) };
  }
  const LATE_FEE = 500;        // check-out after 12:00 noon, until 6 PM
  const NOON = 12 * 60;
  const SIX_PM = 18 * 60;
  const nowMins = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const receiptNo = (n) => "R-" + String(n).padStart(6, "0");

  /* ---------- STORAGE (replace this block with your backend) ---------- */
  const KEY = "oakhaven_frontdesk_v2"; // v2: bills + check-out data
  let memory = null; // fallback if localStorage is blocked

  function seed() {
    const t = today();
    const rooms = [];
    [
      ["Executive Club", [101, 102, 103, 104, 105, 201, 202, 203, 204, 205]],
      ["1-BR Suite", [301, 302, 303, 304, 305]],
      ["2-BR Suite", [401, 402, 403, 404, 405]],
    ].forEach(([type, nos]) =>
      nos.forEach((no) => rooms.push({ no, floor: Math.floor(no / 100), type, status: "available" }))
    );
    const setRoom = (no, status) => (rooms.find((r) => r.no === no).status = status);
    [102, 104, 203, 305, 404].forEach((n) => setRoom(n, "occupied"));
    setRoom(201, "cleaning");
    setRoom(405, "out-of-service");

    let seq = 300;
    const R = (id, guestId, guest, type, room, a, d, paid, status, o = {}) => {
      const res = {
        id, guestId, guest, type, room,
        arrive: addDays(t, a), depart: addDays(t, d), paid, status,
        rate: RATES[type], loyalty: o.loyalty || 0, extraGuest: 0,
      };
      const nights = nightsBetween(res.arrive, res.depart);
      const booking = stayCharge(res.rate, nights, res.loyalty);
      const rcpt = paid ? receiptNo(++seq) : null;
      res.charges = [{
        id: "c1", kind: "booking", source: "Booking", amount: booking.total, paid, method: paid ? "E-Wallet" : null, receipt: rcpt,
        label: `${type}, ${nights} night${nights > 1 ? "s" : ""} (booking)`,
      }];
      (o.services || []).forEach((sv, i) => {
        const settled = sv.paid !== false;
        res.charges.push({
          id: "s" + (i + 1), kind: "service", source: "Service", ref: "SRV-0" + (331 + i),
          label: sv.qty > 1 ? `${sv.name} x${sv.qty}` : sv.name, amount: money(sv.price * sv.qty),
          paid: settled, method: settled ? "E-Wallet" : null, receipt: settled ? rcpt : null,
        });
      });
      return res;
    };
    const reservations = [
      R("RSV-1052", "GST-2026-1115", "Jake Sim", "Executive Club", 101, 0, 2, true, "reserved", {
        loyalty: 0.1, services: [{ name: "Spa massage", price: 1200, qty: 1 }, { name: "Breakfast", price: 450, qty: 2 }],
      }),
      R("RSV-1045", "GST-2026-1013", "Rian Huzon", "1-BR Suite", 301, 0, 2, false, "reserved"),
      R("RSV-1048", "GST-2026-1021", "Eclipse Sean", "2-BR Suite", 401, 0, 3, true, "reserved"),
      R("RSV-1051", "GST-2026-1034", "Anna Dela Cruz", "Executive Club", 202, 0, 1, false, "reserved"),
      R("RSV-1578", "GST-2026-0988", "Adriana Williams", "2-BR Suite", 404, -2, 2, true, "checked-in"),
      R("RSV-1690", "GST-2026-0991", "Libby Madrigal", "Executive Club", 102, -2, 3, true, "checked-in"),
      // Leaving today (check-out demo): one with an unpaid spa massage, two that are ready.
      R("RSV-1601", "GST-2026-1002", "Magnolia San Jose", "1-BR Suite", 305, -1, 0, true, "checked-in", {
        services: [{ name: "Spa massage", price: 1200, qty: 1, paid: false }],
      }),
      R("RSV-1602", "GST-2026-1007", "Timoty De Leon", "Executive Club", 203, -1, 0, true, "checked-in", { loyalty: 0.1 }),
      R("RSV-1099", "GST-2026-1041", "Talia Yuzon", "Executive Club", 104, -2, 0, true, "checked-in"),
      // Room 104 is booked again today, so Talia cannot simply extend (shows the "move to another room" path).
      R("RSV-1711", "GST-2026-1125", "Mara Lopez", "Executive Club", 104, 0, 2, true, "reserved"),
      // A future booking so the transfer page can show a "reserved" room:
      R("RSV-1710", "GST-2026-1120", "Zhang Linghe", "Executive Club", 103, 2, 4, true, "reserved"),
    ];
    return { rooms, reservations, transfers: [], receiptSeq: seq };
  }

  const looksValid = (st) =>
    st && Array.isArray(st.rooms) && Array.isArray(st.reservations) &&
    st.reservations.every((r) => r && Array.isArray(r.charges) && r.id && r.arrive && r.depart);
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        // Itapon ang lumang/sirang data (galing sa ibang bersyon) at mag-seed ulit, para hindi mag-blank ang page.
        if (looksValid(saved)) return saved;
      }
      const fresh = seed();
      localStorage.setItem(KEY, JSON.stringify(fresh));
      return fresh;
    } catch (e) {
      return (memory = memory || seed());
    }
  }
  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { memory = state; }
  }
  /* ---------- end STORAGE ---------- */

  const roomOf = (state, no) => state.rooms.find((r) => r.no === Number(no));

  function getReservation(id) {
    const q = String(id || "").trim().toUpperCase();
    return q ? load().reservations.find((r) => r.id.toUpperCase() === q) || null : null;
  }

  function unpaidReservations() {
    return load().reservations.filter(
      (reservation) => reservation.status === "reserved" && !reservation.paid
    );
  }

  function payReservation(id, method) {
    const state = load();
    const reservation = state.reservations.find((item) => item.id === id);
    if (!reservation || reservation.status !== "reserved") {
      return { ok: false, error: "Only active reservations can be paid here." };
    }
    if (!["Cash", "Card", "E-Wallet"].includes(method)) {
      return { ok: false, error: "Invalid payment method." };
    }

    const due = (reservation.charges || []).filter(
      (charge) => charge.kind === "booking" && !charge.paid
    );
    if (!due.length) return { ok: false, error: "This reservation is already paid." };

    const receipt = takeReceipt(state);
    due.forEach((charge) => Object.assign(charge, { paid: true, method, receipt }));
    reservation.paid = true;
    save(state);
    return {
      ok: true,
      receipt,
      method,
      paid: due.reduce((total, charge) => total + charge.amount, 0),
    };
  }

  const arrivals = () =>
    load().reservations.filter((r) => r.status === "reserved" && r.arrive <= today());
  const inHouse = () => load().reservations.filter((r) => r.status === "checked-in");
  const transfers = () => load().transfers.slice().sort((a, b) => b.at.localeCompare(a.at));

  /* Why can't this reservation be checked in? null = it can. */
  function checkInProblem(res) {
    const state = load();
    if (res.status === "checked-in") return { code: "done", text: `Already checked in to Room ${res.room}.` };
    if (res.status !== "reserved") return { code: "closed", text: "This reservation is no longer active." };
    if (res.arrive > today()) return { code: "early", text: `This guest arrives on ${fmt(res.arrive)}.` };
    if (!res.paid) return { code: "unpaid", text: "Payment is required before check-in." };
    const room = roomOf(state, res.room);
    if (!room || room.status !== "available") {
      const why = room ? room.status.replace("-", " ") : "unknown";
      return { code: "room", text: `Room ${res.room} is not ready (${why}). Assign another room or ask housekeeping.` };
    }
    return null;
  }

  function checkIn(id) {
    const state = load();
    const res = state.reservations.find((r) => r.id === id);
    if (!res) return { ok: false, error: "Reservation not found." };
    const problem = checkInProblem(res);
    if (problem) return { ok: false, error: problem.text };
    res.status = "checked-in";
    roomOf(state, res.room).status = "occupied";
    save(state);
    return { ok: true, reservation: res };
  }

  /* Rooms the guest could move to. Same room type only (same rate).
     extraNights > 0 is used by the "extend stay" flow. */
  function roomOptions(res, extraNights = 0) {
    const state = load();
    const t = today();
    const end = addDays(res.depart, extraNights);
    return state.rooms
      .filter((r) => r.type === res.type && r.no !== res.room)
      .map((r) => {
        const base = { no: r.no, floor: r.floor, type: r.type, selectable: false };
        if (r.status === "out-of-service") return { ...base, state: "out-of-service", label: "Out of service", note: "unavailable" };
        if (r.status === "cleaning") return { ...base, state: "cleaning", label: "Cleaning", note: "pending" };
        const occupant = state.reservations.find((x) => x.room === r.no && x.status === "checked-in" && x.id !== res.id);
        if (r.status === "occupied" || occupant)
          return { ...base, state: "occupied", label: "Occupied", note: occupant ? `until ${fmt(occupant.depart)}` : "occupied" };
        const clash = state.reservations
          .filter((x) => x.room === r.no && x.id !== res.id && x.status === "reserved" && x.arrive < end && x.depart > t)
          .sort((a, b) => a.arrive.localeCompare(b.arrive))[0];
        if (clash) return { ...base, state: "reserved", label: "Reserved", note: `from ${fmt(clash.arrive)}` };
        return { ...base, state: "available", label: "Available", note: `Free ${fmt(t)}-${fmt(end)}`, selectable: true };
      })
      .sort((a, b) => Number(b.selectable) - Number(a.selectable) || a.no - b.no);
  }

  function transfer(id, toRoom, reason) {
    const state = load();
    const res = state.reservations.find((r) => r.id === id);
    if (!res || res.status !== "checked-in") return { ok: false, error: "Only in-house guests can be transferred." };
    if (!String(reason || "").trim()) return { ok: false, error: "Enter the reason for the transfer." };
    const pick = roomOptions(res).find((o) => o.no === Number(toRoom));
    if (!pick || !pick.selectable) return { ok: false, error: "That room is no longer available. Choose another room." };
    const from = res.room;
    roomOf(state, from).status = "cleaning"; // housekeeping picks it up
    roomOf(state, pick.no).status = "occupied";
    res.room = pick.no;
    state.transfers.push({ id, from, to: pick.no, reason: reason.trim(), at: new Date().toISOString() });
    save(state);
    return { ok: true, from, to: pick.no, reservation: res };
  }

  /* ================= SERVICES ================= */
 
const MAX_QTY = 20;
 
const SERVICES = [
  {
    id: "spa",
    name: "Spa massage",
    info: "Relaxing massage treatment",
    price: 1200
  },
  {
    id: "breakfast",
    name: "Breakfast",
    info: "Breakfast meal service",
    price: 450
  },
  {
    id: "laundry",
    name: "Laundry",
    info: "Laundry and clothing care",
    price: 300
  },
  {
    id: "transport",
    name: "Transportation",
    info: "Hotel transportation service",
    price: 800
  },
  {
    id: "other",
    name: "Other request",
    info: "Additional guest request",
    price: 0
  }
];
 
function unpaidServices(id) {
  const res = getReservation(id);
 
  if (!res) return [];
 
  return (res.charges || []).filter(
    (c) => c.kind === "service" && !c.paid
  );
}

function payServices(id, method) {
  const state = load();

  const res = state.reservations.find(
    r => r.id === id
  );

  if (!res || res.status !== "checked-in") {
    return {
      ok: false,
      error: "Only checked-in guests can pay for services."
    };
  }

  if (!["Cash", "Card", "E-Wallet"].includes(method)) {
    return {
      ok: false,
      error: "Invalid payment method."
    };
  }

  const unpaid = res.charges.filter(
    c => c.kind === "service" && !c.paid
  );

  if (!unpaid.length) {
    return {
      ok: false,
      error: "No unpaid services found."
    };
  }

  const receipt = takeReceipt(state);

  const items = unpaid.map(c => ({ ...c }));

  unpaid.forEach(c => {
    c.paid = true;
    c.method = method;
    c.receipt = receipt;
  });

  save(state);

  return {
    ok: true,
    receipt,
    method,
    paid: sumOf(unpaid),
    items
  };
}
 
function addServices(id, items, note = "") {
  const state = load();
 
  const res = state.reservations.find(
    (r) => r.id === id
  );
 
  if (!res || res.status !== "checked-in") {
    return {
      ok: false,
      error: "Select a checked-in guest."
    };
  }
 
  if (!Array.isArray(items) || !items.length) {
    return {
      ok: false,
      error: "Choose at least one service."
    };
  }
 
  for (const item of items) {
    const service = SERVICES.find(
      (s) => s.id === item.id
    );
 
    if (
      !service ||
      !Number.isInteger(item.qty) ||
      item.qty < 1 ||
      item.qty > MAX_QTY
    ) {
      return {
        ok: false,
        error: "Invalid service or quantity."
      };
    }
 
    if (item.id === "other" && !String(note).trim()) {
      return {
        ok: false,
        error: "Add a note for the Other request."
      };
    }
  }
 
  const added = [];
 
  for (const item of items) {
    const service = SERVICES.find(
      (s) => s.id === item.id
    );
 
    const label = service.id === "other"
      ? `Other: ${String(note).trim()}`
      : service.name;
 
    const uniqueId =
      "svc-" +
      Date.now() +
      "-" +
      Math.random().toString(36).slice(2, 10);
 
    const charge = {
      id: uniqueId,
      kind: "service",
      source: "Service",
      ref: "SRV-" + uniqueId.slice(-8).toUpperCase(),
      label: item.qty > 1
        ? `${label} x${item.qty}`
        : label,
      amount: money(service.price * item.qty),
      paid: false,
      method: null,
      receipt: null
    };
 
    res.charges.push(charge);
    added.push(charge);
  }
 
  save(state);
 
  return {
    ok: true,
    added
  };
}
 
function removeServiceRequest(id, requestId) {
  const state = load();
 
  const res = state.reservations.find(
    (r) => r.id === id
  );
 
  if (!res || res.status !== "checked-in") {
    return {
      ok: false,
      error: "Reservation not found or not checked in."
    };
  }
 
  const index = res.charges.findIndex(
    (c) =>
      c.id === requestId &&
      c.kind === "service" &&
      !c.paid
  );
 
  if (index === -1) {
    return {
      ok: false,
      error: "Unpaid service request not found."
    };
  }
 
  res.charges.splice(index, 1);
 
  save(state);
 
  return { ok: true };
}


  /* ================= Check-out ================= */
  const sumOf = (list) => money(list.reduce((n, c) => n + c.amount, 0));
  const nextReceipt = (state) => receiptNo((state.receiptSeq || 300) + 1);
  const takeReceipt = (state) => { state.receiptSeq = (state.receiptSeq || 300) + 1; return receiptNo(state.receiptSeq); };
  const peekReceipt = () => nextReceipt(load());

  /* Late rules: after 12:00 noon the guest pays P500 until 6 PM.
     Past 6 PM it becomes one more night and the Admin decides, so the desk cannot check out. */
  function lateInfo(res, mins) {
    const none = { fee: 0, late: false, pastSix: false };
    if (res.status !== "checked-in" || res.depart > today()) return none;
    if (res.depart < today() || mins > SIX_PM) return { fee: 0, late: false, pastSix: true };
    if (mins > NOON) return { fee: (res.charges || []).some((c) => c.kind === "late") ? 0 : LATE_FEE, late: true, pastSix: false };
    return none;
  }

  /* Everything on the guest's bill: paid items, unpaid items and a late fee that is due right now. */
  function summary(id, mins = nowMins()) {
    const res = getReservation(id);
    if (!res) return null;
    const items = (res.charges || []).map((c) => ({ ...c }));
    const late = lateInfo(res, mins);
    if (late.fee)
      items.push({ id: "late*", kind: "late", label: "Late check-out (to 6 PM)", source: "Policy", amount: late.fee, paid: false, method: null, receipt: null, virtual: true });
    const unpaid = items.filter((c) => !c.paid);
    return { res, items, unpaid, late, total: sumOf(items), paidTotal: sumOf(items.filter((c) => c.paid)), balance: sumOf(unpaid) };
  }

  /* Rows for the Check-out list: guests leaving on dateIso (or, with a search, any in-house guest). */
  function listFor(dateIso, query, mins = nowMins()) {
    const q = String(query || "").trim().toLowerCase();
    const known = load().reservations.filter((r) => r.status === "checked-in" || r.status === "checked-out");
    const pool = q ? known : known.filter((r) => r.depart === dateIso);
    return pool
      .filter((r) => !q || [r.id, r.guest, String(r.room)].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => a.room - b.room)
      .map((r) => {
        const s = summary(r.id, mins);
        const notes = s.unpaid.map((c) => (c.kind === "late" ? "late fee" : c.label));
        if (s.late.pastSix && r.status === "checked-in") notes.push("past 6 PM: Admin decides");
        const state = r.status === "checked-out" ? "out" : s.balance > 0 ? "balance" : "ready";
        return { res: r, balance: s.balance, late: s.late, note: notes.join(" + "), state };
      });
  }

  /* Pay what is owed (unpaid items + any late fee) in one payment. */
  function payBalance(id, method, mins = nowMins()) {
    const state = load();
    const res = state.reservations.find((r) => r.id === id);
    if (!res || res.status !== "checked-in") return { ok: false, error: "Only in-house guests can settle a balance." };
    const late = lateInfo(res, mins);
    if (late.fee)
      res.charges.push({ id: "late", kind: "late", label: "Late check-out (to 6 PM)", source: "Policy", amount: late.fee, paid: false, method: null, receipt: null });
    const due = res.charges.filter((c) => !c.paid);
    if (!due.length) return { ok: false, error: "There is nothing to pay." };
    const receipt = takeReceipt(state);
    due.forEach((c) => Object.assign(c, { paid: true, method, receipt }));
    save(state);
    return { ok: true, receipt, method, paid: sumOf(due), items: due };
  }

  function checkOut(id, mins = nowMins()) {
    const s = summary(id, mins);
    if (!s || s.res.status !== "checked-in") return { ok: false, code: "status", error: "Only in-house guests can be checked out." };
    if (s.late.pastSix)
      return { ok: false, code: "pastSix", error: "It is past 6 PM: one more night applies and the Admin decides. Extend the stay or ask the Admin." };
    if (s.balance > 0) return { ok: false, code: "balance", error: "Pay the balance first." };
    const state = load();
    const res = state.reservations.find((r) => r.id === id);
    res.status = "checked-out";
    res.outAt = new Date().toISOString();
    const room = roomOf(state, res.room);
    if (room) room.status = "cleaning"; // housekeeping picks it up
    save(state);
    return { ok: true, reservation: res };
  }

  /* What it would take to add `nights` nights: price, and whether another guest has the room. */
  const MAX_EXTEND = 7;
  function extendQuote(id, nights) {
    const state = load();
    const res = state.reservations.find((r) => r.id === id);
    if (!res || res.status !== "checked-in") return null;
    const n = Math.min(MAX_EXTEND, Math.max(1, parseInt(nights, 10) || 1));
    const out = addDays(res.depart, n);
    const clash = state.reservations
      .filter((x) => x.id !== res.id && x.room === res.room && x.status === "reserved" && x.arrive < out && x.depart > res.depart)
      .sort((a, b) => a.arrive.localeCompare(b.arrive))[0] || null;
    const strip = [];
    const stayed = nightsBetween(res.arrive, res.depart);
    for (let i = -Math.min(2, stayed); i < 0; i++) strip.push({ date: addDays(res.depart, i), state: "stay", who: res.guest });
    for (let i = 0; i < n; i++) {
      const d = addDays(res.depart, i);
      const taken = clash && d >= clash.arrive && d < clash.depart;
      strip.push({ date: d, state: taken ? "blocked" : "free", who: taken ? clash.guest : null });
    }
    const charge = stayCharge(res.rate || RATES[res.type], n, res.loyalty || 0, 0);
    const paidSoFar = sumOf((res.charges || []).filter((c) => c.paid));
    return {
      res, nights: n, maxNights: MAX_EXTEND, newOut: out, strip, charge, paidSoFar,
      conflict: clash ? { id: clash.id, guest: clash.guest, arrive: clash.arrive } : null,
    };
  }

  /* Save an extension (after it was paid). opts.toRoom = also move the guest to that room. */
  function extend(id, nights, opts = {}) {
    const q = extendQuote(id, nights);
    if (!q) return { ok: false, error: "Only in-house guests can extend their stay." };
    const toRoom = opts.toRoom ? Number(opts.toRoom) : null;
    if (toRoom) {
      if (!String(opts.reason || "").trim()) return { ok: false, error: "Enter the reason for the room transfer." };
      const pick = roomOptions(q.res, q.nights).find((o) => o.no === toRoom);
      if (!pick || !pick.selectable) return { ok: false, error: "That room is no longer available. Choose another room." };
    } else if (q.conflict) {
      return { ok: false, error: `Room ${q.res.room} is booked by ${q.conflict.guest} from ${fmt(q.conflict.arrive)}. Move the guest to another room.` };
    }
    const state = load();
    const res = state.reservations.find((r) => r.id === id);
    const receipt = takeReceipt(state);
    const from = res.room;
    res.charges.push({
      id: "x" + (res.charges.length + 1), kind: "extension", source: "Extension",
      label: `Extra night${q.nights > 1 ? "s" : ""} x${q.nights}`, amount: q.charge.total,
      paid: true, method: opts.method || "Cash", receipt,
    });
    if (toRoom) {
      roomOf(state, from).status = "cleaning";
      roomOf(state, toRoom).status = "occupied";
      res.room = toRoom;
      state.transfers.push({ id, from, to: toRoom, reason: String(opts.reason).trim(), at: new Date().toISOString(), extended: q.nights });
    }
    res.depart = q.newOut;
    save(state);
    return { ok: true, receipt, charge: q.charge, newOut: q.newOut, room: res.room, from, moved: !!toRoom, reservation: res };
  }

  function reset() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    memory = null;
  }

  window.FrontDesk = {
  // Services
  SERVICES,
  MAX_QTY,
  unpaidServices,
  addServices,
  removeServiceRequest,
  payServices,
    // helpers
    today, fmt, addDays, nightsBetween, TYPE_LABEL, CHECK_IN_TIME, CHECK_OUT_TIME,
    // rooms (used by Housekeeping)
    rooms: () => load().rooms,
    setRoomStatus: (no, status) => { const st = load(); const r = roomOf(st, no); if (r) { r.status = status; save(st); } },
    // data
    getReservation, unpaidReservations, payReservation, arrivals, inHouse, transfers, checkInProblem, checkIn, roomOptions, transfer, reset,
    // money + check-out
    RATES, LATE_FEE, MAX_EXTEND, money, stayCharge, nowMins, peekReceipt,
    summary, listFor, payBalance, checkOut, extendQuote, extend,
  };
})();
