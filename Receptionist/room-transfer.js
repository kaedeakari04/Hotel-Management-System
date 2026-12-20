if (window.HMSApi?.enabled()) {
  window.HMSRemote.dispatch().catch((error) => {
    console.error(error);
    const message = document.getElementById("formMsg");
    if (message) message.textContent = error.message || "Unable to load room-transfer data.";
  });
} else {
/* room-transfer.js - Room Transfer page. Needs frontdesk-data.js loaded first.

   URL options:
     room-transfer.html?res=RSV-1052                      normal transfer (guest is in-house)
     room-transfer.html?res=RSV-1052&mode=extend&nights=1 transfer + extend stay (from Check-out);
                                                          confirm goes to check-out.html (payment) instead of saving */
(function () {
  "use strict";
  const FD = window.FrontDesk;
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;
  const PILL = { available: "ok", occupied: "busy", cleaning: "warn", reserved: "muted", "out-of-service": "bad" };

  const params = new URLSearchParams(location.search);
  const isExtend = params.get("mode") === "extend";
  const extraNights = isExtend ? Math.max(1, parseInt(params.get("nights"), 10) || 1) : 0;
  const res = FD.getReservation(params.get("res"));

  let options = [];
  let picked = null;

  /* ---------- Guard: need an in-house guest ---------- */
  if (!res || res.status !== "checked-in") {
    $("pageTitle").textContent = "Room Transfer";
    document.querySelector(".transfer-reference-grid").innerHTML = `
      <section class="panel" style="grid-column:1/-1">
        <h2>No guest selected</h2>
        <p>Room transfers are for guests who are already checked in. Pick a guest from the In-House list.</p>
        <a class="btn btn-dark" href="check-in.html">Go to Check-in</a>
      </section>`;
    return;
  }

  /* ---------- Static facts ---------- */
  const newOut = FD.addDays(res.depart, extraNights);
  if (isExtend) {
    $("pageTitle").textContent = "Room Transfer : Extend Stay";
    $("confirmBtn").textContent = "Confirm transfer & Pay";
    // Cancel / Back return to the "Extend stay" screen of the Check-out module.
    const backToExtend = `check-out.html?view=extend&res=${encodeURIComponent(res.id)}&nights=${extraNights}`;
    $("cancelBtn").href = backToExtend;
    $("backBtn").href = backToExtend;
    // This is a Check-out flow, so light up the Check-Out tab instead of Check-In.
    document.querySelectorAll(".oak-nav a").forEach((a) => {
      if (a.getAttribute("href") === "check-in.html") a.removeAttribute("aria-current");
      if (a.getAttribute("href") === "check-out.html") a.setAttribute("aria-current", "page");
    });
  }
  $("fGuest").textContent = res.guest;
  $("fGuestId").textContent = res.guestId;
  $("fRes").textContent = res.id;
  $("fRoom").textContent = `${res.room}, ${res.type}`;
  $("fIn").textContent = `${FD.fmt(res.arrive)}, ${FD.CHECK_IN_TIME}`;
  $("fOut").textContent = `${FD.fmt(newOut)}, ${FD.CHECK_OUT_TIME}`;
  $("fNights").textContent = FD.nightsBetween(res.arrive, newOut);
  $("typeChip").textContent = res.type;
  $("fromBox").innerHTML = `Room ${esc(res.room)}<small>From</small>`;

  /* ---------- Room list ---------- */
  function loadOptions() {
    options = FD.roomOptions(res, extraNights);
    const floors = [...new Set(options.map((o) => o.floor))].sort();
    const sel = $("floorSel");
    sel.innerHTML = `<option value="all">All</option>` + floors.map((f) => `<option value="${f}">Floor ${f}</option>`).join("");
  }

  function renderRooms() {
    const floor = $("floorSel").value;
    const list = options.filter((o) => floor === "all" || String(o.floor) === floor);
    const box = $("roomList");
    box.querySelectorAll(".room-opt, .empty-note").forEach((n) => n.remove());

    if (!list.length) {
      box.insertAdjacentHTML("beforeend", `<p class="empty-note hint">No ${esc(res.type)} rooms on this floor.</p>`);
      return;
    }
    box.insertAdjacentHTML("beforeend", list.map((o) => `
      <label class="room-opt ${o.selectable ? "" : "is-disabled"} ${picked === o.no ? "is-picked" : ""}">
        <input type="radio" name="room" value="${o.no}" ${o.selectable ? "" : "disabled"} ${picked === o.no ? "checked" : ""}>
        <span class="name"><b>Room ${o.no}</b><span>Floor ${o.floor} | ${esc(o.type)}</span></span>
        ${pill(PILL[o.state], o.label)}
        <span class="note">${esc(o.note)}</span>
      </label>`).join(""));
  }

  function renderConfirm() {
    const to = $("toBox");
    if (picked) {
      to.className = "box to";
      to.innerHTML = `Room ${picked}<small>To</small>`;
    } else {
      to.className = "box to is-empty";
      to.innerHTML = `Choose a room<small>To</small>`;
    }
    $("confirmBtn").disabled = !(picked && $("reason").value.trim());
  }

  /* ---------- Events ---------- */
  $("floorSel").addEventListener("change", renderRooms);

  $("roomList").addEventListener("change", (e) => {
    if (e.target.name !== "room") return;
    picked = Number(e.target.value);
    renderRooms();
    renderConfirm();
    $("formMsg").textContent = "";
  });

  $("reason").addEventListener("input", renderConfirm);

  $("confirmBtn").addEventListener("click", () => {
    const msg = $("formMsg");
    msg.className = "msg";
    msg.textContent = "";

    if (isExtend) {
      // Extend + transfer is saved after payment succeeds. Hand the choice to the Check-out payment screen.
      const q = new URLSearchParams({
        view: "extend-pay", res: res.id, room: picked, nights: extraNights, reason: $("reason").value.trim(),
      });
      location.href = `check-out.html?${q}`;
      return;
    }

    const out = FD.transfer(res.id, picked, $("reason").value);
    if (!out.ok) {
      msg.className = "msg error";
      msg.textContent = out.error;
      loadOptions();          // room list may have changed
      if (!options.some((o) => o.no === picked && o.selectable)) picked = null;
      renderRooms();
      renderConfirm();
      return;
    }
    $("doneText").textContent = `${res.guest} moved from Room ${out.from} to Room ${out.to}.`;
    $("doneDialog").showModal();
  });

  /* ---------- Start ---------- */
  loadOptions();
  renderRooms();
  renderConfirm();
})();
}
