/* receipt.js - ONE Official Receipt layout for the whole hotel (Check-Out and Extend Stay).
   Edit HOTEL and RECEPTIONIST below; everything on the receipt reads from them.
   Needs frontdesk-data.js (window.FrontDesk).
     OakReceipt.html(FD.summary(id))            -> check-out receipt
     OakReceipt.extension({ ... })              -> extend-stay receipt (see below) */
(function () {
  "use strict";
  const FD = window.FrontDesk;

  const HOTEL = {
    name: "Oakhaven Hotel & Suites",
    tagline: "Where timeless comfort takes root",
    address: "Hotel address, City, Philippines",     // TODO: put the real address
    phone: "+63 000 000 0000",                       // TODO
    email: "frontdesk@oakhaven.example",             // TODO
    tin: "000-000-000-000",                          // TODO: VAT-registered TIN
    logo: "logo.png",
  };
  const RECEPTIONIST = { name: "Ana R.", id: "RCP-001", role: "Receptionist" }; // TODO: real staff ID

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const peso = (n) => (n < 0 ? "-" : "") + "₱" + Math.abs(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
  const stamp = (d) => d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) + ", " + d.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
  const ymd = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");

  /* The one layout. m = { type, orNo, issued, settled, statusText, guest[], stay[], items[], payments[], refs, total, paid, balance, signer } */
  function sheet(m) {
    const dl = (rows) => rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("");
    const rows = m.items.map((c, i) => `
      <tr>
        <td class="n">${i + 1}</td>
        <td>${esc(c.label)}</td>
        <td>${esc(c.ref || "-")}</td>
        <td>${esc(c.payment)}</td>
        <td class="r">${peso(c.amount)}</td>
      </tr>`).join("");
    const methods = m.payments.map((p) => `<div><span>${esc(p.method)}</span><span>${peso(p.amount)}</span></div>`).join("") || `<div><span>-</span><span>${peso(0)}</span></div>`;

    return `
    <article class="or-sheet">
      <header class="or-head">
        <img class="or-logo" src="${HOTEL.logo}" alt="${esc(HOTEL.name)} logo">
        <div class="or-hotel">
          <h2>${esc(HOTEL.name)}</h2>
          <p class="or-tag">${esc(HOTEL.tagline)}</p>
          <p>${esc(HOTEL.address)}</p>
          <p>Tel ${esc(HOTEL.phone)} &nbsp;|&nbsp; ${esc(HOTEL.email)}</p>
          <p>VAT Reg. TIN: ${esc(HOTEL.tin)}</p>
        </div>
        <div class="or-meta">
          <h1>Official Receipt</h1>
          <dl>
            <dt>OR No.</dt><dd>${esc(m.orNo)}</dd>
            <dt>Transaction</dt><dd>${esc(m.type)}</dd>
            <dt>Date issued</dt><dd>${esc(stamp(m.issued))}</dd>
            <dt>Status</dt><dd class="${m.settled ? "ok" : "due"}">${esc(m.statusText)}</dd>
          </dl>
        </div>
      </header>

      <section class="or-grid">
        <div class="or-box"><h3>Guest</h3><dl>${dl(m.guest)}</dl></div>
        <div class="or-box"><h3>Stay</h3><dl>${dl(m.stay)}</dl></div>
      </section>

      <table class="or-items">
        <thead><tr><th class="n">#</th><th>Description</th><th>Reference</th><th>Payment</th><th class="r">Amount</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>

      <section class="or-bottom">
        <div class="or-pay">
          <h3>Payment received</h3>
          ${methods}
          <p class="or-small">Payment receipt no.: ${esc(m.refs || "-")}</p>
        </div>
        <div class="or-totals">
          <div><span>Total charges</span><span>${peso(m.total)}</span></div>
          <div><span>Amount paid</span><span>${peso(m.paid)}</span></div>
          <div class="grand"><span>${m.settled ? "Balance" : "Balance due"}</span><span>${peso(m.balance)}</span></div>
        </div>
      </section>
      <p class="or-small">All amounts are in Philippine Peso (₱) and include the service charge and VAT.</p>

      <footer class="or-foot">
        <div class="or-sign">
          <div class="line"></div>
          <p><b>${esc(RECEPTIONIST.name)}</b></p>
          <p>${esc(RECEPTIONIST.role)} &middot; ID ${esc(RECEPTIONIST.id)}</p>
          <p class="or-small">Issued by</p>
        </div>
        <div class="or-sign">
          <div class="line"></div>
          <p><b>${esc(m.signer)}</b></p>
          <p>Guest signature</p>
          <p class="or-small">Received the above in good order</p>
        </div>
      </footer>
      <p class="or-thanks">Thank you for staying with us. We hope to welcome you back to Oakhaven.</p>
      <p class="or-thanks small">This document serves as your official receipt.</p>
    </article>`;
  }

  /* ---------- Check-out ---------- */
  function html(s, opts = {}) {
    const r = s.res;
    const out = r.status === "checked-out";
    const issued = opts.issuedAt || (out && r.outAt ? new Date(r.outAt) : new Date());
    const settled = s.balance <= 0;
    const paidBy = {};
    s.items.filter((c) => c.paid).forEach((c) => { paidBy[c.method] = (paidBy[c.method] || 0) + c.amount; });
    return sheet({
      type: "Check-out",
      orNo: "OR-" + r.id.replace(/^RSV-/, "") + "-" + ymd(issued),
      issued, settled, statusText: settled ? "PAID IN FULL" : "BALANCE DUE",
      guest: [["Name", esc(r.guest)], ["Guest ID", esc(r.guestId)], ["Reservation", esc(r.id)]],
      stay: [
        ["Room", `${esc(r.room)} &middot; ${esc(r.type)}`],
        ["Check-in", `${esc(day(r.arrive))}, ${FD.CHECK_IN_TIME}`],
        ["Check-out", esc(out && r.outAt ? stamp(new Date(r.outAt)) : day(r.depart) + ", " + FD.CHECK_OUT_TIME)],
        ["Nights", FD.nightsBetween(r.arrive, r.depart)],
      ],
      items: s.items.map((c) => ({ label: c.label, ref: c.ref || c.receipt, payment: c.paid ? c.method : "Unpaid", amount: c.amount })),
      payments: Object.keys(paidBy).map((k) => ({ method: k, amount: paidBy[k] })),
      refs: [...new Set(s.items.filter((c) => c.receipt).map((c) => c.receipt))].join(", "),
      total: s.total, paid: s.paidTotal, balance: s.balance, signer: r.guest,
    });
  }

  /* ---------- Extend stay ----------
     o = { res, quote (FD.extendQuote), paid (bool), method, receiptNo, toRoom (number|null), issuedAt } */
  function extension(o) {
    const r = o.res, q = o.quote, c = q.charge;
    const issued = o.issuedAt || new Date();
    const method = o.paid ? o.method : "Unpaid";
    const ref = o.receiptNo || "";
    const items = [
      { label: `${r.type} x ${q.nights} night${q.nights > 1 ? "s" : ""} (${peso(c.rate)} / night)`, amount: c.room },
    ];
    if (c.loyalty) items.push({ label: `Loyalty discount ${Math.round(c.loyaltyPct * 100)}% (room only)`, amount: -c.loyalty });
    if (c.extra) items.push({ label: "Extra guest", amount: c.extra });
    items.push({ label: "Service charge 10%", amount: c.service }, { label: "VAT 12%", amount: c.vat });
    items.forEach((i) => { i.ref = ref; i.payment = method; });
    const total = c.total;
    return sheet({
      type: "Stay extension",
      orNo: "OR-" + r.id.replace(/^RSV-/, "") + "-" + ymd(issued) + "-EXT",
      issued, settled: !!o.paid, statusText: o.paid ? "PAID IN FULL" : "UNPAID",
      guest: [["Name", esc(r.guest)], ["Guest ID", esc(r.guestId)], ["Reservation", esc(r.id)]],
      stay: [
        ["Room", o.toRoom ? `${esc(r.room)} &rarr; ${esc(o.toRoom)} &middot; ${esc(r.type)}` : `${esc(r.room)} &middot; ${esc(r.type)}`],
        ["Check-in", `${esc(day(r.arrive))}, ${FD.CHECK_IN_TIME}`],
        ["Old check-out", `${esc(day(r.depart))}, ${FD.CHECK_OUT_TIME}`],
        ["New check-out", `${esc(day(q.newOut))}, ${FD.CHECK_OUT_TIME}`],
        ["Nights added", q.nights],
      ],
      items,
      payments: o.paid ? [{ method: o.method, amount: total }] : [],
      refs: o.paid ? ref : "",
      total, paid: o.paid ? total : 0, balance: o.paid ? 0 : total, signer: r.guest,
    });
  }

  window.OakReceipt = { html, extension, HOTEL, RECEPTIONIST };
})();
