if (window.HMSApi?.enabled()) {
  window.HMSRemote.dispatch().catch((error) => {
    console.error(error);
    const message = document.getElementById("formMsg");
    if (message) message.textContent = error.message || "Unable to load check-in data.";
  });
} else {
/* checkin.js - Check-in page. Needs frontdesk-data.js loaded first. */
(function () {
  "use strict";
  const FD = window.FrontDesk;
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;

  let current = null;      // reservation shown in the search card
  let moveTarget = null;   // in-house reservation picked for transfer

  /* ---------- Arrival list ---------- */
  function renderStats() {
    // The reference design intentionally has no KPI strip; keep only the arrival date.
    $("arrDate").textContent = FD.fmt(FD.today());
  }

  function renderArrivals() {
    const rows = FD.arrivals();
    $("arrivalRows").innerHTML = rows.length
      ? rows.map((r) => `
        <tr class="${current && current.id === r.id ? "is-active" : ""}">
          <td><button type="button" class="link-btn" data-res="${esc(r.id)}">${esc(r.id)}</button></td>
          <td>${esc(r.guest)}</td>
          <td>${esc(r.type)}</td>
          <td>${r.paid ? pill("ok", "Confirmed") : pill("warn", "Pending")}</td>
        </tr>`).join("")
      : `<tr><td colspan="4" class="empty">No arrivals waiting to check in.</td></tr>`;
  }

  /* ---------- In-house list ---------- */
  function renderInHouse() {
    const rows = FD.inHouse();
    $("houseRows").innerHTML = rows.length
      ? rows.map((r) => `
        <tr class="${moveTarget && moveTarget.id === r.id ? "is-active" : ""}">
          <td>${esc(r.id)}</td>
          <td>${esc(r.guest)}</td>
          <td>${esc(r.room)}</td>
          <td>${esc(FD.fmt(r.depart))}</td>
          <td><button type="button" class="btn btn-brown btn-sm" data-move="${esc(r.id)}"
              aria-label="Transfer ${esc(r.guest)} from room ${esc(r.room)}">Transfer</button></td>
        </tr>`).join("")
      : `<tr><td colspan="5" class="empty">No guests are in the house.</td></tr>`;
  }

  function renderMove() {
    const btn = $("moveBtn");
    if (!moveTarget) {
      $("moveText").textContent = "Pick Transfer on a guest in the In-House list.";
      btn.disabled = true;
      return;
    }
    $("moveText").textContent = `Move ${moveTarget.guest} out of Room ${moveTarget.room}?`;
    btn.disabled = false;
  }

  /* ---------- Search result card ---------- */
  function renderResult(query) {
    const card = $("result");
    const confirm = $("confirmBtn");
    $("formMsg").textContent = "";
    $("formMsg").className = "msg";
    confirm.disabled = true;

    if (!query) {
      card.className = "result-card is-empty";
      card.textContent = "Type a reservation number or pick one from the arrival list.";
      return;
    }
    if (!current) {
      card.className = "result-card is-empty";
      card.textContent = `No reservation found for "${query}".`;
      return;
    }

    const problem = FD.checkInProblem(current);
    const status = current.status === "checked-in"
      ? pill("muted", "Checked in")
      : current.paid ? pill("paid", "Paid") : pill("bad", "Unpaid");
    card.className = "result-card";
    card.innerHTML = `
      <strong>${esc(current.guest)} | ${esc(FD.TYPE_LABEL[current.type] || current.type)} : ROOM ${esc(current.room)}</strong>
      <div class="row">Status: ${status}</div>
`;

    if (problem) {
      const msg = $("formMsg");
      msg.className = "msg error";
      msg.textContent = problem.text + " ";
      if (problem.code === "unpaid") {
        const a = document.createElement("a");
        a.href = `payment.html?${new URLSearchParams({ ref: current.id, source: "frontdesk" })}`;
        a.textContent = "Go to payment";
        msg.appendChild(a);
      }
    } else {
      confirm.disabled = false;
    }
  }

  function lookup(query) {
    current = FD.getReservation(query);
    renderResult(String(query || "").trim());
    renderStats();
    renderArrivals();
  }

  /* ---------- Events ---------- */
  $("resNo").addEventListener("input", (e) => lookup(e.target.value));

  $("arrivalRows").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-res]");
    if (!btn) return;
    $("resNo").value = btn.dataset.res;
    lookup(btn.dataset.res);
  });

  $("houseRows").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-move]");
    if (!btn) return;
    moveTarget = FD.getReservation(btn.dataset.move);
    renderInHouse();
    renderMove();
    $("moveBtn").focus();
  });

  $("moveBtn").addEventListener("click", () => {
    if (moveTarget) location.href = `room-transfer.html?res=${encodeURIComponent(moveTarget.id)}`;
  });

  $("confirmBtn").addEventListener("click", () => {
    if (!current) return;
    const result = FD.checkIn(current.id);
    if (!result.ok) {
      $("formMsg").className = "msg error";
      $("formMsg").textContent = result.error;
      return;
    }
    const r = result.reservation;
    $("doneText").textContent = `${r.guest} is now in Room ${r.room}.`;
    $("doneDialog").showModal();
    current = FD.getReservation(r.id);
    renderResult($("resNo").value.trim());
    renderStats();
    renderArrivals();
    renderInHouse();
  });

  /* ---------- Start ---------- */
  renderStats();
  renderArrivals();
  renderInHouse();
  renderMove();
  const preset = new URLSearchParams(location.search).get("res") || $("resNo").value.trim();
  if (preset) {
    $("resNo").value = preset;
    lookup(preset);
  } else {
    renderResult("");
  }
})();
}
