(function (global) {
  "use strict";

  const api = global.HMSApi;
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[character]));
  const money = (cents) => (Number(cents || 0) / 100).toLocaleString("en-PH", {
    style: "currency", currency: "PHP", minimumFractionDigits: 2,
  });
  const isoDate = (value) => {
    const text = String(value || "").trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (iso) return text;
    const display = /^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})$/.exec(text);
    if (!display) return "";
    return `${display[3]}-${display[1].padStart(2, "0")}-${display[2].padStart(2, "0")}`;
  };
  const today = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const addDays = (value, days) => {
    const date = new Date(`${value}T00:00:00`);
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const displayDate = (value) => {
    const date = new Date(`${value}T00:00:00`);
    return `${String(date.getMonth() + 1).padStart(2, "0")} / ${String(date.getDate()).padStart(2, "0")} / ${date.getFullYear()}`;
  };
  const toast = (message) => {
    if (typeof global.toast === "function") return global.toast(message);
    const target = $("remoteMessage") || document.querySelector("main");
    let node = $("remoteMessage");
    if (!node) {
      node = document.createElement("p");
      node.id = "remoteMessage";
      node.setAttribute("role", "status");
      target?.prepend(node);
    }
    node.textContent = message;
  };
  const showError = (error) => {
    console.error(error);
    toast(error?.message || "The request could not be completed.");
  };
  const rooms = [
    { type: "exec", name: "Executive Club Signature Room", max: 3 },
    { type: "one", name: "One Bedroom Signature Suite", max: 4 },
    { type: "two", name: "Two Bedroom Signature Suite", max: 6 },
  ];

  async function dashboard() {
    const data = await api.getDashboard();
    const counts = data.counts || {};
    $("stats").innerHTML = [
      ["Available Rooms for Today", counts.available, `of ${counts.total}`],
      ["Occupied", counts.occupied, `${counts.total ? Math.round(counts.occupied / counts.total * 100) : 0}%`],
      ["Arrivals today", data.arrivals?.length || 0, "from reservations"],
      ["Departures today", data.departures?.length || 0, "due today"],
    ].map(([label, amount, note]) => `<div class="stat">${esc(label)}<b>${Number(amount) || 0}</b>${esc(note)}</div>`).join("");
    $("arrivals").innerHTML = (data.arrivals || []).map((item) =>
      `<tr><td>${esc(item.id)}</td><td>${esc(item.guest)}</td><td>${esc(item.roomType || "")}</td><td>${esc(item.status)}</td></tr>`
    ).join("") || '<tr><td colspan="4">None today.</td></tr>';
    $("departures").innerHTML = (data.departures || []).map((item) =>
      `<tr><td>${esc(item.guest)}</td><td>${esc(item.room)}</td><td>${money(item.balanceCents)}</td><td>${item.balanceCents ? "Open" : "Settled"}</td></tr>`
    ).join("") || '<tr><td colspan="4">None today.</td></tr>';
    $("board").innerHTML = (data.rooms || []).map((room) =>
      `<span class="${room.status === "out_of_service" ? "out" : room.status === "occupied" ? "occupied" : room.status === "cleaning" ? "out" : "available"}">${esc(room.room)}</span>`
    ).join("");
  }

  async function searchRooms() {
    const form = $("stay");
    const inField = $("in");
    const outField = $("out");
    if (!inField.value) inField.value = displayDate(today());
    if (!outField.value) outField.value = displayDate(addDays(today(), 2));
    $("adults").value ||= "2";
    $("young").value ||= "0";
    $("older").value ||= "0";
    $("typeFilter").innerHTML = '<option value="">All rooms</option>' +
      rooms.map((room) => `<option value="${room.type}">${esc(room.name)}</option>`).join("");

    const run = async () => {
      const start = isoDate(inField.value);
      const end = isoDate(outField.value);
      if (!start || !end || start < today() || start >= end) {
        $("tip").textContent = "Choose valid current/future dates; check-out must be later.";
        $("results").replaceChildren();
        return;
      }
      const result = await api.getAvailability(start, end);
      const eligible = result.rooms || [];
      $("tip").textContent = `${eligible.length} available room(s) for the selected dates.`;
      $("results").innerHTML = rooms.map((type) => {
        const matches = eligible.filter((room) => room.room_type === type.type);
        const starting = matches.length ? Math.min(...matches.map((room) => room.base_rate_cents)) : 0;
        const people = Number($("adults").value || 0) + Number($("young").value || 0) + Number($("older").value || 0);
        const eligibleCount = matches.filter((room) => room.capacity >= people).length;
        return `<tr data-type="${type.type}"><td>${esc(type.name)}</td><td>${type.max}</td><td>${eligibleCount}</td><td>${money(starting)}</td><td><button type="button" class="btn btn-dark" data-type="${type.type}" ${eligibleCount ? "" : "disabled"}>Select</button></td></tr>`;
      }).join("");
      const days = Array.from({ length: 14 }, (_, index) => addDays(start, index));
      $("cal").innerHTML = `<b>Room</b>${days.map((day) => `<b>${esc(day.slice(5))}</b>`).join("")}` +
        eligible.map((room) => `<b>${esc(room.room_number)}</b>${days.map((day) => `<span class="${day >= start && day < end ? "reserved" : "available"}" title="Room ${room.room_number}, ${day}"></span>`).join("")}`).join("");
      $("cal").style.gridTemplateColumns = `70px repeat(14, minmax(36px, 1fr))`;
    };

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      run().catch(showError);
    });
    $("typeFilter").addEventListener("change", run);
    $("results").addEventListener("click", (event) => {
      const type = event.target.closest("[data-type]")?.dataset.type;
      if (!type) return;
      const query = new URLSearchParams({
        type,
        in: inField.value,
        out: outField.value,
        adults: $("adults").value,
        young: $("young").value,
        older: $("older").value,
      });
      location.href = `reservation.html?${query}`;
    });
    $("clear").addEventListener("click", () => {
      form.reset();
      inField.value = displayDate(today());
      outField.value = displayDate(addDays(today(), 2));
      run().catch(showError);
    });
    $("adults").value ||= "2";
    await run();
  }

  async function createReservationPage() {
    const query = new URLSearchParams(location.search);
    const guests = await api.getGuests();
    let selectedGuest = guests.find((guest) => guest.id === query.get("guest")) || null;
    const start = query.get("in") ? isoDate(query.get("in")) : today();
    const end = query.get("out") ? isoDate(query.get("out")) : addDays(today(), 2);
    $("in").value = displayDate(start);
    $("out").value = displayDate(end);
    $("adults").value = query.get("adults") || "2";
    $("young").value = query.get("young") || "0";
    $("older").value = query.get("older") || "0";
    $("extra").value = query.get("extra") || "0";
    let selectedRoom = Number(query.get("room")) || 0;
    let plan = query.get("plan") || "Dream Vacation";
    const typeParam = query.get("type") || "exec";
    let availability = [];

    const drawGuests = () => {
      const term = $("guestSearch").value.trim().toLowerCase();
      const list = guests.filter((guest) => `${guest.firstName} ${guest.lastName} ${guest.phone} ${guest.guestEmail}`.toLowerCase().includes(term));
      $("guestList").innerHTML = list.slice(0, 20).map((guest) =>
        `<button type="button" class="card ${selectedGuest?.id === guest.id ? "picked" : ""}" data-guest="${esc(guest.id)}"><b>${esc(guest.firstName)} ${esc(guest.lastName)}</b>${esc(guest.phone)} | ${esc(guest.guestEmail)}</button>`
      ).join("") || "<p>No guest found. Register a new guest.</p>";
    };
    const draw = async () => {
      const checkIn = isoDate($("in").value);
      const checkOut = isoDate($("out").value);
      availability = checkIn && checkOut && checkIn < checkOut
        ? (await api.getAvailability(checkIn, checkOut)).rooms
        : [];
      const counts = Number($("adults").value || 0) + Number($("young").value || 0) + Number($("older").value || 0) + Number($("extra").value || 0);
      $("types").innerHTML = rooms.map((type) => {
        const free = availability.filter((room) => room.room_type === type.type && room.capacity >= counts);
        return `<button type="button" class="card type ${type.type === typeParam ? "picked" : ""}" data-room-type="${type.type}" ${free.length ? "" : "disabled"}><span><b>${esc(type.name)}</b>Rooms left: ${free.length}</span><i>from ${money(free[0]?.base_rate_cents || 0)}</i></button>`;
      }).join("");
      const requestedType = $("types").querySelector(".picked")?.dataset.roomType || typeParam;
      const freeRooms = availability.filter((room) => room.room_type === requestedType && room.capacity >= counts);
      if (!freeRooms.some((room) => room.room_number === selectedRoom)) selectedRoom = freeRooms[0]?.room_number || 0;
      $("room").innerHTML = freeRooms.map((room) => `<option value="${room.room_number}" ${selectedRoom === room.room_number ? "selected" : ""}>${room.room_number}</option>`).join("");
      $("tip").textContent = !selectedGuest ? "Select a guest. Prices are confirmed by the server when saved." : !freeRooms.length ? "No suitable room is available for those dates." : "Availability and final pricing are checked again by the server.";
      $("yes").disabled = $("no").disabled = !selectedGuest || !freeRooms.length;
      const rate = freeRooms[0]?.base_rate_cents || 0;
      $("bill").textContent = `Estimated room rate: ${money(rate)} per night, plus applicable service charge and VAT. The server calculates the final amount.`;
    };
    $("guestSearch").addEventListener("input", drawGuests);
    $("guestList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-guest]");
      if (!button) return;
      selectedGuest = guests.find((guest) => guest.id === button.dataset.guest);
      drawGuests();
      draw().catch(showError);
    });
    $("types").addEventListener("click", (event) => {
      if (event.target.closest("[data-room-type]")) {
        $("types").querySelectorAll("[data-room-type]").forEach((button) => button.classList.toggle("picked", button === event.target.closest("[data-room-type]")));
        draw().catch(showError);
      }
    });
    $("room").addEventListener("change", () => { selectedRoom = Number($("room").value); });
    $("plans").innerHTML = ["Tonight's Special", "Dream Vacation", "Web rate"].map((item) =>
      `<button type="button" class="btn ${plan === item ? "btn-dark" : ""}" data-plan="${esc(item)}">${esc(item)}</button>`
    ).join("");
    $("plans").addEventListener("click", (event) => {
      const button = event.target.closest("[data-plan]");
      if (!button) return;
      plan = button.dataset.plan;
      $("plans").querySelectorAll("[data-plan]").forEach((item) => item.classList.toggle("btn-dark", item === button));
    });
    $("stay").addEventListener("change", () => draw().catch(showError));
    $("stay").addEventListener("input", () => draw().catch(showError));
    $("clear").addEventListener("click", () => { location.href = "reservation.html"; });
    const save = async (withServices) => {
      const roomType = $("types").querySelector(".picked")?.dataset.roomType || typeParam;
      const result = await api.createReservation({
        guestId: selectedGuest?.id,
        room: Number($("room").value),
        roomType,
        checkIn: isoDate($("in").value),
        checkOut: isoDate($("out").value),
        adults: Number($("adults").value),
        childrenUnder6: Number($("young").value),
        childrenOver6: Number($("older").value),
        extraGuests: Number($("extra").value),
        plan,
      });
      const id = result.reservation.id;
      location.href = withServices
        ? `amenities.html?ref=${encodeURIComponent(id)}`
        : `payment.html?ref=${encodeURIComponent(id)}`;
    };
    $("yes").addEventListener("click", () => save(true).catch(showError));
    $("no").addEventListener("click", () => save(false).catch(showError));
    drawGuests();
    await draw();
  }

  async function paymentPage() {
    const reservationId = new URLSearchParams(location.search).get("ref");
    if (!reservationId) {
      $("unpaid").hidden = false;
      const reservations = await api.getReservations({ status: "pending" });
      $("unpaidList").innerHTML = reservations.map((item) =>
        `<a class="line" href="payment.html?ref=${encodeURIComponent(item.id)}"><span>${esc(item.id)} | ${esc(item.guest)} | Room ${esc(item.room)}</span><span>${money(item.totalCents)}</span></a>`
      ).join("") || "<p>No pending payments.</p>";
      return;
    }
    const [details, quote] = await Promise.all([
      api.request(`/reservations/${encodeURIComponent(reservationId)}`),
      api.paymentQuote(reservationId),
    ]);
    const reservation = details.reservation;
    $("pay").hidden = false;
    $("billTitle").textContent = `BILL: ${reservation.id} (${reservation.guest})`;
    $("items").innerHTML = `<div class="line"><span>Reservation total</span><span>${money(reservation.totalCents)}</span></div>`;
    $("due").innerHTML = `<div class="line total"><span>Amount due</span><span>${money(quote.amountCents)}</span></div>`;
    $("simulate").hidden = true;
    $("methods").querySelectorAll("[data-method]").forEach((button) => {
      button.dataset.method = button.dataset.method === "Cash" ? "Cash" : "PayMongo";
      if (button.dataset.method === "PayMongo") button.textContent = "Pay online";
    });
    let paid = reservation.paymentStatus === "paid" || reservation.status === "reserved" ||
      (reservation.totalCents > 0 && quote.amountCents === 0);
    const setPaid = (payment) => {
      paid = true;
      $("status").textContent = "Paid";
      $("status").className = "pill available";
      $("timer").textContent = "Payment confirmed by server";
      $("receipt").textContent = `Payment complete for ${reservation.id}. Receipt: ${payment.receiptNumber || "available in payment record"}.`;
      $("after").hidden = false;
      $("cash").disabled = $("link").disabled = true;
    };
    if (paid) setPaid({});
    $("methods").addEventListener("click", (event) => {
      const button = event.target.closest("[data-method]");
      if (!button) return;
      const online = button.dataset.method === "PayMongo";
      $("cash").hidden = online;
      $("link").hidden = !online;
    });
    $("cash").addEventListener("click", async () => {
      if (paid) return;
      const result = await api.cashPayment(reservationId, quote.amountCents);
      setPaid(result.payment || {});
    });
    const startOnlinePayment = async () => {
      const session = await api.createPayMongoCheckout(reservationId);
      $("status").textContent = "Checkout created";
      $("timer").textContent = "Waiting for PayMongo confirmation";
      global.location.assign(session.checkoutUrl);
    };
    $("link").addEventListener("click", () => startOnlinePayment().catch(showError));
    $("retry").addEventListener("click", () => startOnlinePayment().catch(showError));
    $("later").addEventListener("click", () => { location.href = "reservation-dashboard.html"; });
    $("checkin").addEventListener("click", async () => {
      await api.checkIn(reservationId);
      location.href = "reservation-dashboard.html";
    });
    document.querySelectorAll("[data-print]").forEach((button) => button.addEventListener("click", () => print()));
  }

  async function amenitiesPage() {
    const reservationId = new URLSearchParams(location.search).get("ref");
    if (!reservationId) throw new Error("Reservation reference is missing.");
    const details = await api.request(`/reservations/${encodeURIComponent(reservationId)}`);
    const services = await api.getServiceCatalog();
    let reservation = details.reservation;
    const selected = {};
    const draw = () => {
      $("items").innerHTML = services.map((service) =>
        `<div class="item"><b>${esc(service.name)}</b><span>${esc(service.description || "")}</span><div class="qty"><strong>${money(service.unit_price_cents)}</strong><span><button type="button" data-id="${esc(service.id)}" data-step="-1" ${!selected[service.id] ? "disabled" : ""}>−</button><em>${selected[service.id] || 0}</em><button type="button" class="plus" data-id="${esc(service.id)}" data-step="1" ${selected[service.id] >= 20 ? "disabled" : ""}>+</button></span></div></div>`
      ).join("");
      const rows = services.filter((service) => selected[service.id]);
      $("picked").innerHTML = `<p class="who"><b>${esc(reservation.guest)} | Room ${esc(reservation.room)}</b><br>${esc(reservation.checkIn)} – ${esc(reservation.checkOut)}</p>` +
        `<table><thead><tr><th>Service</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${rows.map((service) => `<tr><td>${esc(service.name)}</td><td>${selected[service.id]}</td><td>${money(service.unit_price_cents * selected[service.id])}</td></tr>`).join("") || "<tr><td colspan=3>No service selected.</td></tr>"}</tbody></table>`;
    };
    $("items").addEventListener("click", (event) => {
      const button = event.target.closest("[data-id]");
      if (!button) return;
      selected[button.dataset.id] = Math.min(20, Math.max(0, (selected[button.dataset.id] || 0) + Number(button.dataset.step)));
      draw();
    });
    $("toPay").addEventListener("click", async () => {
      const items = Object.entries(selected).filter(([, quantity]) => quantity > 0)
        .map(([serviceId, quantity]) => ({ serviceId, quantity }));
      if (items.length) await api.addServices(reservationId, items);
      location.href = `payment.html?ref=${encodeURIComponent(reservationId)}`;
    });
    $("backRsv").addEventListener("click", () => { location.href = `reservation.html?guest=${encodeURIComponent(reservation.guestId)}`; });
    draw();
  }

  async function checkInPage() {
    const [arrivals, inHouse] = await Promise.all([
      api.getReservations({ status: "reserved" }),
      api.getReservations({ status: "checked_in" }),
    ]);
    $("arrDate").textContent = new Date().toLocaleDateString();
    $("arrivalRows").innerHTML = arrivals.map((item) =>
      `<tr><td><button type="button" class="link-btn" data-res="${esc(item.id)}">${esc(item.id)}</button></td><td>${esc(item.guest)}</td><td>${esc(item.type)}</td><td>${item.paid ? "Confirmed" : "Pending"}</td></tr>`
    ).join("") || '<tr><td colspan="4">No arrivals.</td></tr>';
    $("houseRows").innerHTML = inHouse.map((item) =>
      `<tr><td>${esc(item.id)}</td><td>${esc(item.guest)}</td><td>${esc(item.room)}</td><td>${esc(item.checkOut)}</td><td><a href="room-transfer.html?res=${encodeURIComponent(item.id)}">Transfer</a></td></tr>`
    ).join("") || '<tr><td colspan="5">No in-house guests.</td></tr>';
    const lookup = async (id) => {
      if (!id) return;
      const result = await api.request(`/reservations/${encodeURIComponent(id)}`);
      $("result").textContent = `${result.reservation.guest} | Room ${result.reservation.room} | ${result.reservation.status} | ${result.reservation.paymentStatus}`;
      $("confirmBtn").disabled = result.reservation.status !== "reserved" || !result.reservation.paid;
    };
    $("resNo").addEventListener("input", () => lookup($("resNo").value.trim()).catch(showError));
    $("arrivalRows").addEventListener("click", (event) => {
      const button = event.target.closest("[data-res]");
      if (!button) return;
      $("resNo").value = button.dataset.res;
      lookup(button.dataset.res).catch(showError);
    });
    $("confirmBtn").addEventListener("click", async () => {
      const result = await api.checkIn($("resNo").value.trim());
      $("doneText").textContent = `${result.reservation.guest || "Guest"} checked in.`;
      $("doneDialog").showModal();
    });
    const preset = new URLSearchParams(location.search).get("res") || $("resNo").value;
    if (preset) lookup(preset).catch(showError);
  }

  async function checkoutPage() {
    const params = new URLSearchParams(location.search);
    const reservations = await api.getReservations({ status: "checked_in" });
    const query = params.get("res");
    if (query) {
      const detail = await api.request(`/reservations/${encodeURIComponent(query)}`);
      $("pageTitle").textContent = "Check-Out";
      $("sFacts").textContent = `${detail.reservation.guest} | Room ${detail.reservation.room} | ${detail.reservation.id}`;
      $("sMsg").textContent = "Balance and checkout eligibility are validated by the server. Late checkout and extensions are disabled until their charges can be paid.";
      $("sProceed").addEventListener("click", async () => {
        const result = await api.checkOut(query);
        $("doneTitle").textContent = "Checked out";
        $("doneText").textContent = `${result.reservation.guest || detail.reservation.guest} has checked out.`;
        $("doneDialog").showModal();
      });
      $("sPrint").addEventListener("click", () => print());
      document.querySelectorAll('[data-view="list"]').forEach((element) => { element.hidden = true; });
      document.querySelectorAll('[data-view="summary"]').forEach((element) => { element.hidden = false; });
      return;
    }
    document.querySelectorAll("[data-view]").forEach((element) => { element.hidden = element.dataset.view !== "list"; });
    $("listRows").innerHTML = reservations.map((item) =>
      `<tr><td>${esc(item.id)}</td><td>${esc(item.guest)}</td><td>${esc(item.room)}</td><td>${esc(item.checkOut)}</td><td>-</td><td>${money(item.totalCents)}</td><td>${esc(item.paymentStatus)}</td><td>-</td><td><a class="btn btn-brown btn-sm" href="check-out.html?view=summary&res=${encodeURIComponent(item.id)}">Check-out</a> <span title="Disabled until extension charges can be quoted and paid">Extend unavailable</span></td></tr>`
    ).join("") || '<tr><td colspan="9">No in-house reservations.</td></tr>';
  }

  async function servicesPage() {
  const [reservations, services] = await Promise.all([
    api.getReservations({ status: "checked_in" }),
    api.getServiceCatalog()
  ]);

  const catalog = services.map(service => ({
    id: String(service.service_id),
    name: service.service_name,
    description: service.description || "",
    price: Number(service.price || 0),
    code: service.service_code || ""
  }));

  let selected =
    new URLSearchParams(location.search).get("res") || "";

  if (
    selected &&
    !reservations.some(r => String(r.id) === selected)
  ) {
    selected = "";
  }

  const draft = {};
  let requests = [];
let busy = false;
let loadVersion = 0;
let serviceAmountCents = 0;

  const current = () =>
    reservations.find(r => String(r.id) === selected);

  const peso = amount => money(Number(amount || 0) * 100);

  function setMsg(text) {
    $("msg").textContent = text || "";
  }

  function drawRooms() {
    const query = $("guestSearch").value.trim().toLowerCase();

    const list = reservations.filter(r =>
      !query ||
      `${r.id} ${r.guest} ${r.room}`
        .toLowerCase()
        .includes(query)
    );

    $("rooms").innerHTML = list.map(r => `
      <button
        type="button"
        class="room-card ${String(r.id) === selected ? "picked" : ""}"
        data-res="${esc(r.id)}"
      >
        <b>Room ${esc(r.room)}</b>
        <span>${esc(r.guest)}</span>
        <span>${esc(r.id)}</span>
      </button>
    `).join("") ||
      '<p class="svc-empty">No checked-in guests found.</p>';
  }

  function drawHead() {
    const r = current();

    $("head").className = "svc-head" + (r ? "" : " none");

    $("head").innerHTML = r
      ? `
        <b>Room ${esc(r.room)}</b>
        <span>${esc(r.guest)}</span>
        <span>${esc(r.id)}</span>
      `
      : "Select a room first.";
  }

  function drawCards() {
    $("items").innerHTML = catalog.map(service => {
      const qty = draft[service.id] || 0;

      return `
        <div class="svc">
          <b>${esc(service.name)}</b>
          <span>${esc(service.description)}</span>

          <div class="row2">
            <strong>${peso(service.price)}</strong>

            <div class="step">
              <button
                type="button"
                data-id="${esc(service.id)}"
                data-step="-1"
                ${!selected || busy || qty === 0 ? "disabled" : ""}
              >-</button>

              <em>${qty}</em>

              <button
                type="button"
                class="plus"
                data-id="${esc(service.id)}"
                data-step="1"
                ${!selected || busy || qty >= 20 ? "disabled" : ""}
              >+</button>
            </div>
          </div>

          <small>Available</small>
        </div>
      `;
    }).join("");

    $("add").disabled =
      busy ||
      !selected ||
      !Object.values(draft).some(qty => qty > 0);
  }

  function drawRequests() {
    const r = current();

    const active = requests.filter(item =>
      item.request_status !== "cancelled"
    );

    const total = active.reduce(
      (sum, item) => sum + Number(item.total_amount || 0),
      0
    );

    $("reqs").innerHTML = r
      ? `
        <p class="svc-cap">
          Service requests for Room ${esc(r.room)}
        </p>

        ${active.map(item => {
          const service = catalog.find(
            s => s.id === String(item.service_id)
          );

          const canCancel =
  item.request_status === "pending" &&
  item.paid === false;

const cancellationMessage =
  item.paid === true
    ? "This service has already been paid and can no longer be cancelled."
    : item.request_status === "completed"
      ? "This service has already been completed and can no longer be cancelled."
      : "";

          return `
            <div class="req">
              <span>
                ${esc(service?.name || "Service")}
                × ${esc(item.quantity)}

                <small>
  ${esc(item.service_reference)}
  | ${esc(item.request_status)}
  | ${item.paid === true ? "Paid" : "Unpaid"}
</small>
              </span>

              <b>${peso(item.total_amount)}</b>

              ${canCancel ? `
  <button
    type="button"
    class="x"
    data-rm="${esc(item.service_id)}"
    ${busy ? "disabled" : ""}
    aria-label="Cancel ${esc(service?.name || "service")}"
  >×</button>
` : cancellationMessage ? `
  <span
    class="svc-cancel-note"
    title="${esc(cancellationMessage)}"
  >
    ${item.paid === true ? "Paid" : "Completed"}
  </span>
` : ""}

            </div>
          `;
        }).join("") ||
          '<p class="svc-empty">No active requests.</p>'}

        ${active.length ? `
          <div class="req-total">
            <span>Request total</span>
            <span>${peso(total)}</span>
          </div>
        ` : ""}
      `
      : "";

    // Billing integration is not yet verified.
    // Do not send users to payment with an unconfirmed amount.
    const canPay = Boolean(selected && serviceAmountCents > 0);

$("toPay").href = canPay
  ? `service-payment.html?res=${encodeURIComponent(selected)}`
  : "#";

$("toPay").setAttribute(
  "aria-disabled",
  canPay ? "false" : "true"
);

$("toPay").title = canPay
  ? "Pay outstanding service charges"
  : "No unpaid service charges.";

  }

  function drawAll() {
    drawRooms();
    drawHead();
    drawCards();
    drawRequests();
  }

  async function loadRequests() {
  const version = ++loadVersion;
  const reservationId = selected;

  if (!reservationId) {
    requests = [];
    serviceAmountCents = 0;
    drawAll();
    return;
  }

  const [result, quote] = await Promise.all([
    api.getServiceRequests(reservationId),
    api.paymentQuote(reservationId, true)
  ]);

  if (
    version !== loadVersion ||
    reservationId !== selected
  ) {
    return;
  }

  requests = result || [];
  serviceAmountCents = Number(quote.amountCents || 0);

  drawAll();
}

  $("guestSearch").addEventListener("input", drawRooms);

  $("rooms").addEventListener("click", event => {
    const button = event.target.closest("[data-res]");

    if (!button || busy) return;

    selected = button.dataset.res;

    Object.keys(draft).forEach(key => delete draft[key]);

    $("note").value = "";
    setMsg("");

    requests = [];
serviceAmountCents = 0;
drawAll();

    loadRequests().catch(showError);
  });

  $("items").addEventListener("click", event => {
    const button = event.target.closest("[data-id]");

    if (!button || !selected || busy || button.disabled) {
      return;
    }

    const id = button.dataset.id;
    const step = Number(button.dataset.step);

    if (!catalog.some(service => service.id === id)) {
      return;
    }

    draft[id] = Math.min(
      20,
      Math.max(0, (draft[id] || 0) + step)
    );

    drawCards();
  });

  $("add").addEventListener("click", async () => {
    if (!selected || busy) return;

    const items = Object.entries(draft)
      .filter(([, quantity]) => quantity > 0)
      .map(([serviceId, quantity]) => ({
        serviceId,
        quantity
      }));

    if (!items.length) {
      setMsg("Choose at least one service.");
      return;
    }

    const note = $("note").value.trim();

    const hasOther = items.some(item =>
      catalog.find(
        service => service.id === item.serviceId
      )?.code === "other"
    );

    if (hasOther && !note) {
      setMsg("Add a note for the Other request.");
      return;
    }

    busy = true;
    drawCards();

    try {
      await api.addServices(selected, items, note);

      Object.keys(draft).forEach(key => delete draft[key]);

      $("note").value = "";

      setMsg("Service request added successfully.");

      await loadRequests();

    } catch (error) {
      showError(error);
      setMsg(error.message || "Unable to add service request.");

    } finally {
      busy = false;
      drawAll();
    }
  });

  $("reqs").addEventListener("click", async event => {
    const button = event.target.closest("[data-rm]");

    if (!button || !selected || busy) return;

    const serviceId = button.dataset.rm;

    const matching = requests.filter(item =>
      String(item.service_id) === serviceId &&
      item.request_status === "pending"
    );

    if (matching.length !== 1) {
      setMsg(
        "Cannot safely cancel this service. Multiple matching requests may exist."
      );
      return;
    }

    busy = true;
    drawAll();

    try {
      await api.removeService(selected, serviceId);

      setMsg("Service request cancelled successfully.");

      await loadRequests();

    } catch (error) {
      showError(error);
      setMsg(error.message || "Unable to cancel request.");

    } finally {
      busy = false;
      drawAll();
    }
  });

  $("toPay").addEventListener("click", event => {
  if (!selected || serviceAmountCents <= 0) {
    event.preventDefault();
    setMsg("No unpaid service charges for this reservation.");
  }
});

  $("cancel").addEventListener("click", () => {
    if (busy) return;

    selected = "";
requests = [];
serviceAmountCents = 0;

++loadVersion;

    Object.keys(draft).forEach(key => delete draft[key]);

    $("note").value = "";
    $("guestSearch").value = "";

    setMsg("");

    history.replaceState(null, "", "services.html");

    drawAll();
  });

  drawAll();

  await loadRequests();
}

  async function servicePaymentPage() {
  const params = new URLSearchParams(location.search);
  const id = params.get("res") || params.get("ref");

  if (!id) throw new Error("Reservation reference is missing.");

  const [details, requests, catalog, quote] = await Promise.all([
    api.request(`/reservations/${encodeURIComponent(id)}`),
    api.getServiceRequests(id),
    api.getServiceCatalog(),
    api.paymentQuote(id, true)
  ]);

  const reservation = details.reservation;

  $("pay").hidden = false;
  $("unpaid").hidden = true;
  $("simulate").hidden = true;

  $("billTitle").textContent =
    `Services | ${reservation.guest} | Room ${reservation.room}`;

  // Only pending, unpaid services belong in the payment list.
  const unpaid = (requests || []).filter(item =>
    item.request_status === "pending" &&
    item.paid === false
  );

  const serviceRows = unpaid.map(item => {
    const service = catalog.find(s =>
      String(s.service_id) === String(item.service_id)
    );

    return {
      name: service?.service_name || "Service",
      quantity: Number(item.quantity || 0),
      amount: Number(item.total_amount || 0)
    };
  });

  const subtotal = serviceRows.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  // Display breakdown only. Server quote remains authoritative.
  const serviceCharge = Math.round(subtotal * 0.10 * 100) / 100;
  const vat = Math.round((subtotal + serviceCharge) * 0.12 * 100) / 100;

  $("items").innerHTML = `
    ${serviceRows.map(item => `
      <div class="line">
        <span>${esc(item.name)} × ${item.quantity}</span>
        <span>${money(Math.round(item.amount * 100))}</span>
      </div>
    `).join("") || "<p>No unpaid service requests.</p>"}

    ${serviceRows.length ? `
      <div class="line">
        <span>Subtotal</span>
        <span>${money(Math.round(subtotal * 100))}</span>
      </div>
      <div class="line">
        <span>Service Charge (10%)</span>
        <span>${money(Math.round(serviceCharge * 100))}</span>
      </div>
      <div class="line">
        <span>VAT (12%)</span>
        <span>${money(Math.round(vat * 100))}</span>
      </div>
    ` : ""}
  `;

  $("due").innerHTML = `
    <div class="line total">
      <b>Amount due</b>
      <b>${money(quote.amountCents)}</b>
    </div>
  `;

  const receiptPanel = $("receipt");
  const printButtons = [
  $("print"),
  $("reprint")
].filter(Boolean);

  let paid = Number(quote.amountCents) === 0;
  let processing = false;

  printButtons.forEach(button => {
    button.disabled = true;
    button.addEventListener("click", () => {
      if (receiptPanel?.querySelector(".service-receipt")) {
        window.print();
      }
    });
  });

  function showReceipt(payment) {
    const reference =
      payment.payment_reference ||
      payment.paymentReference ||
      null;

    const paymentId =
      payment.payment_id ||
      payment.id ||
      null;

    const amount = Number(
      payment.amount ?? quote.amountCents / 100
    );

    receiptPanel.innerHTML = `
      <div class="service-receipt">
        <h3>OAKHAVEN HOTEL</h3>
        <p>Service Payment Record</p>
        <hr>
        <p><b>Guest:</b> ${esc(reservation.guest)}</p>
        <p><b>Room:</b> ${esc(reservation.room)}</p>
        <p><b>Reservation:</b> ${esc(id)}</p>
        <p><b>Payment Method:</b> ${esc(
  payment.payment_method === "paymongo" ? "PayMongo" : "Cash"
)}</p>
        ${paymentId ? `<p><b>Payment ID:</b> ${esc(paymentId)}</p>` : ""}
        ${reference ? `<p><b>Reference:</b> ${esc(reference)}</p>` : ""}
        <hr>
        <p><b>Amount Paid:</b> ${money(Math.round(amount * 100))}</p>
        <p><b>Status:</b> PAID</p>
        <small>Oakhaven Hotel payment confirmation.</small>
      </div>
    `;

    printButtons.forEach(button => {
      button.disabled = false;
    });
  }

  let selectedMethod = "Cash";

function selectPaymentMethod(method) {
  if (paid || processing) return;

  selectedMethod = method;

  // Update selected button styling
  $("methods").querySelectorAll("[data-method]").forEach(button => {
    const active = button.dataset.method === method;

    button.classList.toggle("btn-dark", active);
    button.setAttribute("aria-pressed", String(active));
  });

  // Show correct payment action
  const isCash = method === "Cash";

  $("cash").hidden = !isCash;
  $("link").hidden = isCash;

  // Ensure CSS does not override visibility
  $("cash").style.display = isCash ? "" : "none";
  $("link").style.display = isCash ? "none" : "";

  $("status").textContent = "Pending";
}

$("methods").addEventListener("click", event => {
  const button = event.target.closest("[data-method]");

  if (!button) return;

  selectPaymentMethod(button.dataset.method);
});

// Initialize Cash as the default payment method
selectPaymentMethod("Cash");

  if (paid) {
  $("status").textContent = "Paid";
  $("status").className = "pill paid";

  $("cash").disabled = true;
  $("link").disabled = true;
  $("retry").disabled = true;

  $("methods").querySelectorAll("[data-method]").forEach(button => {
    button.disabled = true;
  });

  $("timer").textContent = "Payment already settled";
}

if (paid) {
  try {
    const result = await api.request(
      `/reservations/${encodeURIComponent(id)}/service-payments`
    );

    const payments = result.payments || [];

    const latestPayment = payments.find(
      payment =>
        payment.payment_status === "paid" &&
        payment.payment_type === "service"
    );

    if (latestPayment) {
      showReceipt(latestPayment);
    }

  } catch (error) {
    console.error("[SERVICE RECEIPT ERROR]", error);
  }
}

  $("cash").addEventListener("click", async () => {
    if (paid || processing) return;

    processing = true;
    $("cash").disabled = true;

    try {
      const result = await api.cashPayment(
        id,
        quote.amountCents,
        true
      );

      paid = true;

      $("status").textContent = "Paid";
      $("cash").disabled = true;
      $("link").disabled = true;

      showReceipt(result.payment || {});
      toast("Service payment recorded successfully.");

    } catch (error) {
      showError(error);
      $("cash").disabled = false;
    } finally {
      processing = false;
    }
  });

  const startCheckout = async () => {
    if (paid) return;

    const session = await api.createPayMongoCheckout(id, true);
    location.assign(session.checkoutUrl);
  };

  $("link").addEventListener("click", () =>
    startCheckout().catch(showError)
  );

  $("retry").addEventListener("click", () =>
    startCheckout().catch(showError)
  );
}

  async function transferPage() {
    const reservationId = new URLSearchParams(location.search).get("res");
    const details = await api.request(`/reservations/${encodeURIComponent(reservationId)}`);
    const reservation = details.reservation;
    $("fGuest").textContent = reservation.guest;
    $("fGuestId").textContent = reservation.guestId;
    $("fRes").textContent = reservation.id;
    $("fRoom").textContent = `${reservation.room}, ${reservation.type}`;
    $("fIn").textContent = reservation.checkIn;
    $("fOut").textContent = reservation.checkOut;
    const availability = await api.getAvailability(reservation.checkIn, reservation.checkOut);
    const options = availability.rooms.filter((room) => room.room_type === reservation.type && room.room_number !== reservation.room);
    $("roomList").insertAdjacentHTML("beforeend", options.map((room) =>
      `<label class="room-opt"><input type="radio" name="room" value="${room.room_number}"><span class="name"><b>Room ${room.room_number}</b></span><span>Available</span></label>`
    ).join("") || '<p class="empty-note">No same-type rooms available.</p>');
    $("confirmBtn").addEventListener("click", async () => {
      const room = Number(document.querySelector('[name="room"]:checked')?.value);
      if (!room) return toast("Choose a destination room.");
      const result = await api.transfer(reservationId, room, $("reason").value.trim());
      $("doneText").textContent = `Guest transferred to Room ${result.reservation.room?.room_number || room}.`;
      $("doneDialog").showModal();
    });
  }

  async function dispatch() {
    if ($("stats")) return dashboard();
    if ($("results")) return searchRooms();
    if ($("guestList")) return createReservationPage();
    if ($("picked")) return amenitiesPage();
    if (location.pathname.toLowerCase().includes("service-payment") ||
        new URLSearchParams(location.search).get("serviceOnly") === "true") return servicePaymentPage();
    if ($("billTitle") && $("pay")) return paymentPage();
    if ($("arrivalRows")) return checkInPage();
    if ($("listRows") && $("sProceed")) return checkoutPage();
    if ($("guestSearch") && $("rooms") && $("reqs")) return servicesPage();
    if ($("roomList") && $("confirmBtn")) return transferPage();
  }

  global.HMSRemote = Object.freeze({ dispatch });
})(window);
