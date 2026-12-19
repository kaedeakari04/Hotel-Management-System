if (window.HMSApi?.enabled()) {
  window.HMSRemote.dispatch().catch((error) => {
    console.error(error);
    const message = document.getElementById("msg");
    if (message) message.textContent = error.message || "Unable to load service data.";
  });
} else {
// Oakhaven Hotel Management System
// Services Page
// Service requests remain unpaid until payment or check-out.

(() => {
  "use strict";

  const FD = window.FrontDesk;

  const $ = (id) => document.getElementById(id);

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"]/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    }[char]));

  const peso = (amount) =>
    "₱" + Number(amount || 0).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  // State
  let selected = new URLSearchParams(location.search).get("res");
  let draft = {};
  let focusId = null;

  // Check FrontDesk API
  const requiredMethods = [
    "inHouse",
    "getReservation",
    "unpaidServices",
    "addServices",
    "removeServiceRequest"
  ];

  if (
    !FD ||
    !Array.isArray(FD.SERVICES) ||
    requiredMethods.some((name) => typeof FD[name] !== "function")
  ) {
    console.error(
      "FrontDesk Services API is missing or incomplete.",
      FD
    );

    const msg = $("msg");

    if (msg) {
      msg.textContent =
        "Unable to load services. Check frontdesk-data.js.";
    }

    return;
  }

  const MAX_QTY =
    Number.isInteger(FD.MAX_QTY) && FD.MAX_QTY > 0
      ? FD.MAX_QTY
      : 20;

  // Guest helpers
  const guests = () =>
    FD.inHouse()
      .slice()
      .sort((a, b) => a.room - b.room);

  const current = () =>
    selected ? FD.getReservation(selected) : null;

  if (
    selected &&
    (!current() || current().status !== "checked-in")
  ) {
    selected = null;
  }

  // Notifications
  function toast(text) {
    document.querySelector(".toast")?.remove();

    const t = document.createElement("div");

    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = text;

    document.body.append(t);

    setTimeout(() => t.remove(), 3500);
  }

  function setMsg(text) {
    $("msg").textContent = text || "";
  }

  // Draw room list
  function drawRooms() {
    const q = $("guestSearch").value.trim().toLowerCase();

    const list = guests().filter((r) =>
      !q ||
      [
        r.guest,
        r.id,
        r.guestId,
        String(r.room)
      ].some((value) =>
        String(value ?? "").toLowerCase().includes(q)
      )
    );

    $("rooms").innerHTML = list.map((r) => `
      <button
        type="button"
        class="room-card${r.id === selected ? " picked" : ""}"
        data-res="${esc(r.id)}"
      >
        <b>Room ${esc(r.room)}</b>
        <span>${esc(r.guest)}</span>
        <span>${esc(r.guestId)}</span>
      </button>
    `).join("") ||
      '<p class="svc-empty">No in-house guest matches your search.</p>';
  }

  // Draw selected guest
  function drawHead() {
    const r = current();

    $("head").className =
      "svc-head" + (r ? "" : " none");

    $("head").innerHTML = r
      ? `
        <b>Room ${esc(r.room)}</b>
        <span>${esc(r.guest)}</span>
        <span>${esc(r.guestId)}</span>
      `
      : "Select a room first.";
  }

  // Draw service cards
  function drawCards() {
    $("items").innerHTML = FD.SERVICES.map((s) => {
      const qty = draft[s.id] || 0;

      return `
        <div class="svc${s.id === focusId ? " focus" : ""}">
          <b>${esc(s.name)}</b>
          <span>${esc(s.info)}</span>

          <div class="row2">
            <strong>${peso(s.price)}</strong>

            <div class="step">
              <button
                type="button"
                data-id="${esc(s.id)}"
                data-step="-1"
                aria-label="Less ${esc(s.name)}"
                ${!selected || qty === 0 ? "disabled" : ""}
              >-</button>

              <em>${qty}</em>

              <button
                type="button"
                class="plus"
                data-id="${esc(s.id)}"
                data-step="1"
                aria-label="More ${esc(s.name)}"
                ${!selected || qty >= MAX_QTY ? "disabled" : ""}
              >+</button>
            </div>
          </div>

          <small>Available</small>
        </div>
      `;
    }).join("");

    // Enable Add request only when a service is selected
    const hasItems = Object.values(draft).some(
      (qty) => qty > 0
    );

    $("add").disabled = !selected || !hasItems;
  }

  // Draw unpaid requests
  function drawRequests() {
    const r = current();

    const list = r
      ? FD.unpaidServices(r.id)
      : [];

    const total = list.reduce(
      (sum, charge) => sum + Number(charge.amount || 0),
      0
    );

    $("reqs").innerHTML = r
      ? `
        <p class="svc-cap">
          Unpaid requests for Room ${esc(r.room)}
        </p>

        ${
          list.map((c) => `
            <div class="req">
              <span>
                ${esc(c.label)}
                <small>${esc(c.ref)}</small>
              </span>

              <b>${peso(c.amount)}</b>

              <button
                type="button"
                class="x"
                data-rm="${esc(c.id)}"
                aria-label="Remove ${esc(c.label)}"
              >×</button>
            </div>
          `).join("") ||
          '<p class="svc-empty">No request yet.</p>'
        }

        ${
          list.length
            ? `
              <div class="req-total">
                <span>Total</span>
                <span>${peso(total)}</span>
              </div>
            `
            : ""
        }
      `
      : "";

    const pay = $("toPay");

    const canPay = Boolean(r && list.length);

    pay.setAttribute(
      "aria-disabled",
      canPay ? "false" : "true"
    );

    pay.href = canPay
      ? "service-payment.html?res=" +
        encodeURIComponent(r.id)
      : "#";
  }

  // Refresh page
  function drawAll() {
    drawRooms();
    drawHead();
    drawCards();
    drawRequests();
  }

  // Search rooms
  $("guestSearch").addEventListener("input", drawRooms);

  // Select room
  $("rooms").addEventListener("click", (e) => {
    const button = e.target.closest("[data-res]");

    if (!button) return;

    const reservationId = button.dataset.res;

    if (reservationId !== selected) {
      draft = {};
      focusId = null;
      $("note").value = "";
    }

    selected = reservationId;

    setMsg("");
    drawAll();
  });

  // Increase or decrease service quantity
  $("items").addEventListener("click", (e) => {
    const button = e.target.closest("button[data-id]");

    if (!button || !selected || button.disabled) return;

    const id = button.dataset.id;
    const step = Number(button.dataset.step);

    if (!FD.SERVICES.some((s) => s.id === id)) return;

    focusId = id;

    draft[id] = Math.min(
      MAX_QTY,
      Math.max(
        0,
        (draft[id] || 0) + step
      )
    );

    setMsg("");
    drawCards();
  });

  // Add service requests
  $("add").addEventListener("click", () => {
    if (!selected) {
      return setMsg("Select a room first.");
    }

    const items = Object.entries(draft)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({
        id,
        qty
      }));

    if (!items.length) {
      return setMsg("Choose at least one service.");
    }

    const note = $("note").value.trim();

    if (
      items.some((item) => item.id === "other") &&
      !note
    ) {
      return setMsg("Add a note for the Other request.");
    }

    const result = FD.addServices(
      selected,
      items,
      note
    );

    if (!result.ok) {
      return setMsg(result.error);
    }

    draft = {};
    focusId = null;

    $("note").value = "";

    setMsg("");

    toast(
      `${result.added.length} request${
        result.added.length === 1 ? "" : "s"
      } added to the bill.`
    );

    drawAll();
  });

  // Remove unpaid service request
  $("reqs").addEventListener("click", (e) => {
    const button = e.target.closest("[data-rm]");

    if (!button || !selected) return;

    const result = FD.removeServiceRequest(
      selected,
      button.dataset.rm
    );

    if (!result.ok) {
      return setMsg(result.error);
    }

    setMsg("");

    toast("Service request removed successfully.");

    drawRequests();
  });

  // Continue to payment
  $("toPay").addEventListener("click", (e) => {
    if (
      $("toPay").getAttribute("aria-disabled") === "true"
    ) {
      e.preventDefault();
    }
  });

  // Cancel selection
  $("cancel").addEventListener("click", () => {
    selected = null;
    draft = {};
    focusId = null;

    $("note").value = "";
    $("guestSearch").value = "";

    setMsg("");

    history.replaceState(
      null,
      "",
      "services.html"
    );

    drawAll();
  });

  // Initialize
  drawAll();

})();
}
