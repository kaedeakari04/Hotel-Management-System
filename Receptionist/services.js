// Services page: pick an in-house guest, add requests (spa, breakfast, ...) to the bill.
// Data comes from frontdesk-data.js (FrontDesk.*). Requests stay UNPAID until the guest
// pays on service-payment.html or settles the balance at check-out.
(() => {
  "use strict";
  const FD = window.FrontDesk;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const peso = (n) => "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let selected = new URLSearchParams(location.search).get("res"); // reservation id
  let draft = {};      // service id -> qty (not saved until "Add request")
  let focusId = null;  // the card the Quantity box belongs to

  const guests = () => FD.inHouse().slice().sort((a, b) => a.room - b.room);
  const current = () => (selected ? FD.getReservation(selected) : null);
  if (selected && (!current() || current().status !== "checked-in")) selected = null;

  function toast(text) {
    document.querySelector(".toast")?.remove();
    const t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = text;
    document.body.append(t);
    setTimeout(() => t.remove(), 3500);
  }

  function drawRooms() {
    const q = $("guestSearch").value.trim().toLowerCase();
    const list = guests().filter((r) => !q || [r.guest, r.id, r.guestId, String(r.room)].some((v) => String(v).toLowerCase().includes(q)));
    $("rooms").innerHTML = list.map((r) =>
      `<button type="button" class="room-card${r.id === selected ? " picked" : ""}" data-res="${esc(r.id)}"><b>Room ${r.room}</b><span>${esc(r.guest)}</span><span>${esc(r.guestId)}</span></button>`
    ).join("") || '<p class="svc-empty">No in-house guest matches your search.</p>';
  }

  function drawHead() {
    const r = current();
    $("head").className = "svc-head" + (r ? "" : " none");
    $("head").innerHTML = r
      ? `<b>Room ${r.room}</b><span>${esc(r.guest)}</span><span>${esc(r.guestId)}</span>`
      : "Select a room first.";
  }

  function drawCards() {
    $("items").innerHTML = FD.SERVICES.map((s) =>
      `<div class="svc${s.id === focusId ? " focus" : ""}"><b>${esc(s.name)}</b><span>${esc(s.info)}</span>` +
      `<div class="row2"><strong>₱${s.price.toLocaleString("en-PH")}</strong><div class="step">` +
      `<button type="button" data-id="${s.id}" data-step="-1" aria-label="Less ${esc(s.name)}"${selected ? "" : " disabled"}>-</button>` +
      `<em>${draft[s.id] || 0}</em>` +
      `<button type="button" class="plus" data-id="${s.id}" data-step="1" aria-label="More ${esc(s.name)}"${selected ? "" : " disabled"}>+</button>` +
      `</div></div><small>Available</small></div>`
    ).join("");
    $("qty").disabled = !selected || !focusId;
    $("qty").value = focusId ? draft[focusId] || 0 : 0;
    $("add").disabled = !selected;
  }

  function drawRequests() {
    const r = current();
    const list = r ? FD.unpaidServices(r.id) : [];
    const total = list.reduce((n, c) => n + c.amount, 0);
    $("reqs").innerHTML = r
      ? `<p class="svc-cap">Unpaid requests for Room ${r.room}</p>` +
        (list.map((c) => `<div class="req"><span>${esc(c.label)}<small>${esc(c.ref)}</small></span><b>${peso(c.amount)}</b>` +
          `<button type="button" class="x" data-rm="${esc(c.id)}" aria-label="Remove ${esc(c.label)}">×</button></div>`).join("") ||
          '<p class="svc-empty">No request yet.</p>') +
        (list.length ? `<div class="req-total"><span>Total</span><span>${peso(total)}</span></div>` : "")
      : "";
    const pay = $("toPay");
    pay.setAttribute("aria-disabled", list.length ? "false" : "true");
    pay.href = list.length ? "service-payment.html?res=" + encodeURIComponent(r.id) : "#";
  }

  const drawAll = () => { drawRooms(); drawHead(); drawCards(); drawRequests(); };

  function setMsg(text) { $("msg").textContent = text || ""; }

  // ----- events -----
  $("guestSearch").addEventListener("input", drawRooms);
  $("rooms").addEventListener("click", (e) => {
    const b = e.target.closest("[data-res]");
    if (!b) return;
    if (b.dataset.res !== selected) { draft = {}; focusId = null; $("note").value = ""; }
    selected = b.dataset.res;
    setMsg("");
    drawAll();
  });
  $("items").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (!b || !selected) return;
    const id = b.dataset.id;
    focusId = id;
    draft[id] = Math.min(FD.MAX_QTY, Math.max(0, (draft[id] || 0) + Number(b.dataset.step)));
    setMsg("");
    drawCards();
  });
  $("qty").addEventListener("input", () => {
    if (!focusId) return;
    draft[focusId] = Math.min(FD.MAX_QTY, Math.max(0, Math.floor(Number($("qty").value) || 0)));
    $("items").querySelectorAll(".svc").forEach((card, i) => { card.querySelector("em").textContent = draft[FD.SERVICES[i].id] || 0; });
  });
  $("qty").addEventListener("change", drawCards);

  $("add").addEventListener("click", () => {
    const items = Object.entries(draft).filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
    if (!items.length) return setMsg("Choose at least one service.");
    if (items.some((i) => i.id === "other") && !$("note").value.trim()) return setMsg("Add a note for the Other request.");
    const out = FD.addServices(selected, items, $("note").value);
    if (!out.ok) return setMsg(out.error);
    draft = {}; focusId = null; $("note").value = ""; setMsg("");
    toast(`${out.added.length} request${out.added.length > 1 ? "s" : ""} added to the bill.`);
    drawAll();
  });

  $("reqs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rm]");
    if (!b) return;
    FD.removeServiceRequest(selected, b.dataset.rm);
    drawRequests();
  });
  $("toPay").addEventListener("click", (e) => { if ($("toPay").getAttribute("aria-disabled") === "true") e.preventDefault(); });
  $("cancel").addEventListener("click", () => {
    selected = null; draft = {}; focusId = null; $("note").value = ""; $("guestSearch").value = ""; setMsg("");
    history.replaceState(null, "", "services.html");
    drawAll();
  });

  drawAll();
})();
