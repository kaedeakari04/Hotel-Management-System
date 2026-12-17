// Payment for guest service requests (spa, breakfast, ...).
// Same screen and flow as payment.html, but for the unpaid SERVICE items of an in-house guest.
(() => {
  "use strict";
  const FD = window.FrontDesk;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const peso = (n) => (n < 0 ? "-₱" : "₱") + Math.abs(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const row = (label, value, cls = "") => `<div class="line ${cls}"><span>${label}</span><span>${value}</span></div>`;
  const toast = (text) => {
    document.querySelector(".toast")?.remove();
    const t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = text;
    document.body.append(t);
    setTimeout(() => t.remove(), 3500);
  };

  const resId = new URLSearchParams(location.search).get("res");
  const res = FD.getReservation(resId);
  const items = res && res.status === "checked-in" ? FD.unpaidServices(res.id) : [];

  // No guest in the link, or nothing to pay: show the guests that still have unpaid requests.
  if (!res || !items.length) {
    $("unpaid").hidden = false;
    const owing = FD.inHouse().map((r) => ({ r, list: FD.unpaidServices(r.id) })).filter((x) => x.list.length);
    $("unpaidList").innerHTML = owing.map(({ r, list }) =>
      `<a class="line" href="service-payment.html?res=${encodeURIComponent(r.id)}"><span>${esc(r.id)} | ${esc(r.guest)} | Room ${r.room}</span><span>${peso(list.reduce((n, c) => n + c.amount, 0))}</span></a>`
    ).join("") || '<p>No unpaid service requests. <a href="services.html">Go to Services</a></p>';
    return;
  }

  $("pay").hidden = false;
  $("cancel").href = $("later").href = $("doneBack").href = "services.html?res=" + encodeURIComponent(res.id);
  const total = items.reduce((n, c) => n + c.amount, 0);
  let method = "Cash", clock = null, result = null;

  $("billTitle").textContent = `BILL : ${res.id} (${res.guest.toUpperCase()})`;
  $("items").innerHTML = items.map((c) => row(esc(c.label), peso(c.amount))).join("");

  const draw = () => {
    const paid = !!result;
    $("due").innerHTML = row("Total due", peso(paid ? 0 : total), "total") + row("Paid so far", peso(paid ? total : 0));
    if (!paid) return;
    const time = new Date(result.at).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "").toLowerCase();
    const head = '<div class="line sub"><span>Description</span><span>Amount</span></div>';
    $("status").textContent = "Paid";
    $("status").className = "pill available";
    $("receipt").innerHTML = `<h2>Receipt No. ${esc(result.receipt)}<small>${time}</small></h2>`
      + row("Reservation No. :", `<b>${esc(res.id)}</b>`) + row("Guest Name:", `<b>${esc(res.guest)}</b>`) + row("Mode of Payment", esc(result.method))
      + (result.scId ? row("Senior/PWD ID", esc(result.scId)) : "")
      + "<h3>ITEMIZED CHARGES</h3>" + head
      + items.map((c) => row(esc(c.label), peso(c.amount))).join("")
      + row("Total", peso(result.paid), "total");
    clearInterval(clock);
    document.querySelectorAll("#methods button, #cash, #link, #retry, #simulate, #scId").forEach((el) => { el.disabled = true; });
    $("reprint").disabled = $("print").disabled = false;
    $("cancel").setAttribute("aria-disabled", "true");
    $("later").hidden = true;
  };

  const pay = () => {
    const out = FD.payServices(res.id, method, $("scId").value);
    if (!out.ok) return toast(out.error);
    result = out;
    draw();
    toast("Payment recorded.");
    $("done").showModal();
  };

  const startTimer = () => {
    clearInterval(clock);
    const end = Date.now() + 30 * 60000;
    const tick = () => {
      const left = Math.max(0, Math.round((end - Date.now()) / 1000));
      $("timer").textContent = left ? `Valid ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Link expired. Press Retry.";
      $("simulate").disabled = !left;
      $("simulate").hidden = !left;
      $("retry").disabled = false;
      if (!left) clearInterval(clock);
    };
    tick();
    clock = setInterval(tick, 1000);
  };

  const setMethod = (name) => {
    method = name;
    clearInterval(clock);
    $("timer").textContent = "Valid 30:00";
    $("methods").querySelectorAll("button").forEach((b) => b.classList.toggle("btn-dark", b.dataset.method === name));
    $("cash").disabled = name !== "Cash";
    $("link").disabled = name === "Cash";
    $("retry").disabled = true;
    $("simulate").hidden = true;
  };

  $("methods").addEventListener("click", (e) => { if (e.target.dataset.method) setMethod(e.target.dataset.method); });
  $("cash").addEventListener("click", pay);
  $("simulate").addEventListener("click", pay);
  $("link").addEventListener("click", startTimer);
  $("retry").addEventListener("click", startTimer);
  $("print").addEventListener("click", () => window.print());
  $("reprint").addEventListener("click", () => window.print());
  $("cancel").addEventListener("click", (e) => { if ($("cancel").getAttribute("aria-disabled") === "true") e.preventDefault(); });
  setMethod("Cash");
  draw();
})();
