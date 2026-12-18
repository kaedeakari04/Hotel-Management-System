/* check-out.js - Check-out module. Needs frontdesk-data.js loaded first.

   One page, several screens. The screen is picked by the link:
     check-out.html                                   the list (guests leaving today)
     check-out.html?view=summary&res=RSV-1099         bill + Proceed Check-out
     check-out.html?view=pay&res=RSV-1601             pay the remaining balance
     check-out.html?view=extend&res=RSV-1602&nights=1 add nights (or "room is taken" choices)
     check-out.html?view=extend-pay&res=...&nights=1[&room=103&reason=...]   pay for the extension
   For testing the late-fee rules at any hour, add &time=12:20 (24-hour clock) to the link. */
(function () {
  "use strict";
  const FD = window.FrontDesk;
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const peso = (n) => (n < 0 ? "-₱" : "₱") + Math.abs(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;
  const shortDate = (iso) =>
    new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const longDate = (iso) =>
    new Date(iso + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" });

  const params = new URLSearchParams(location.search);
  const view = params.get("view") || "list";
  const resId = params.get("res");

  /* Optional ?time=HH:MM so the late-fee rules can be tried at any hour. */
  const fake = /^(\d{1,2}):(\d{2})$/.exec(params.get("time") || "");
  const fakeMins = fake ? Math.min(1439, Number(fake[1]) * 60 + Number(fake[2])) : null;
  const mins = () => (fakeMins === null ? FD.nowMins() : fakeMins);
  const timeText = (m) => {   // 12:20 PM
    const h = Math.floor(m / 60);
    return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  };
  const clockText = (m) => {
    const h = Math.floor(m / 60);
    return `${((h + 11) % 12) + 1} : ${String(m % 60).padStart(2, "0")}${h >= 12 ? "pm" : "am"}`;
  };

  /* Build a link to a screen (keeps the ?time= test value). */
  const link = (p) => {
    const q = new URLSearchParams(p);
    if (fake) q.set("time", params.get("time"));
    return "check-out.html" + (q.toString() ? "?" + q : "");
  };

  function show(name, title) {
    document.querySelectorAll("[data-view]").forEach((el) => { el.hidden = el.dataset.view !== name; });
    if (title) {
      $("pageTitle").textContent = title;
      document.title = title + " | Oakhaven";
    }
  }
  const missing = () => show("missing", "Check-Out");

  const facts = (pairs) => pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("");
  const stayFacts = (r, extra = [], outTime = FD.CHECK_OUT_TIME) => facts([
    ["Guest", esc(r.guest)],
    ["Guest ID", esc(r.guestId)],
    ["Reservation", esc(r.id)],
    ["Room", `${esc(r.room)}, ${esc(r.type)}`],
    ["Check-in", `${esc(FD.fmt(r.arrive))}, ${FD.CHECK_IN_TIME}`],
    ["Check-out", `${esc(FD.fmt(r.depart))}, ${outTime}`],
    ["Nights", FD.nightsBetween(r.arrive, r.depart)],
    ...extra,
  ]);
  const billRows = (items) => items.map((c) => `
    <tr>
      <td>${esc(c.label)}${c.ref ? ` <small class="ref">${esc(c.ref)}</small>` : ""}</td>
      <td>${c.paid ? `${esc(c.method)} <small class="ref">(${esc(c.receipt)})</small>` : pill("bad", "Unpaid")}</td>
      <td class="r">${peso(c.amount)}</td>
    </tr>`).join("");

  /* ---------- Payment widget (Cash / Card / E-Wallet) ---------- */
  function mountPay(host, cfg) {
    host.innerHTML = "";
    host.appendChild($("payTpl").content.cloneNode(true));
    const q = (s) => host.querySelector(s);
    const status = q('[data-el="status"]');
    const timer = q('[data-el="timer"]');
    const linkBtn = q('[data-act="link"]');
    const retry = q('[data-act="retry"]');
    const sim = q('[data-act="simulate"]');
    const cash = q('[data-act="cash"]');
    let method = "Cash";
    let clock = null;
    let done = false;

    const setMethod = (name) => {
      method = name;
      clearInterval(clock);
      timer.textContent = "Valid 30:00";
      host.querySelectorAll("[data-method]").forEach((b) => b.classList.toggle("btn-dark", b.dataset.method === name));
      cash.disabled = name !== "Cash";
      linkBtn.disabled = name === "Cash";
      retry.disabled = true;
      sim.hidden = true;
      if (cfg.onMethod) cfg.onMethod(name);
    };
    const startTimer = () => {
      clearInterval(clock);
      const end = Date.now() + 30 * 60000;
      const tick = () => {
        const left = Math.max(0, Math.round((end - Date.now()) / 1000));
        timer.textContent = left ? `Valid ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Link expired. Press Retry.";
        sim.hidden = !left;
        retry.disabled = false;
        if (!left) clearInterval(clock);
      };
      tick();
      clock = setInterval(tick, 1000);
    };
    const paid = () => {
      if (done) return;
      if (cfg.onPaid(method) === false) return;
      done = true;
      clearInterval(clock);
      status.textContent = "Paid";
      status.className = "pill paid";
      timer.textContent = "Payment received";
      host.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      sim.hidden = true;
    };

    host.querySelector(".co-methods").addEventListener("click", (e) => {
      const b = e.target.closest("[data-method]");
      if (b && !done) setMethod(b.dataset.method);
    });
    linkBtn.addEventListener("click", startTimer);
    retry.addEventListener("click", startTimer);
    sim.addEventListener("click", paid);
    cash.addEventListener("click", paid);
    setMethod("Cash");
  }

  /* ======================================================================
     1. LIST
     ====================================================================== */
  function listView() {
    show("list", "Check-Out");
    let date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") || "") ? params.get("date") : FD.today();

    function render() {
      const q = $("q").value.trim();
      const rows = FD.listFor(date, q, mins());
      $("dateIn").value = date;
      $("dateTxt").value = shortDate(date) + (date === FD.today() ? " (Today)" : "");
      $("listTitle").textContent = q ? `Search results for "${q}"` : `Check out date: ${longDate(date)}`;
      $("listRows").innerHTML = rows.length
        ? rows.map((x) => {
            const r = x.res;
            const status = x.state === "out" ? pill("muted", "Checked out")
              : x.late.pastSix ? pill("bad", "Past 6 PM")
              : x.state === "balance" ? pill("bad", "Has Balance")
              : pill("paid", "Ready");
            let action = `<span class="dash">-</span>`;
            if (x.state !== "out") {
              const main = x.state === "balance" && !x.late.pastSix
                ? `<a class="btn btn-brown btn-sm" href="${link({ view: "pay", res: r.id })}" aria-label="Pay balance for ${esc(r.guest)}">Pay Balance</a>`
                : `<a class="btn btn-brown btn-sm" href="${link({ view: "summary", res: r.id })}" aria-label="Check out ${esc(r.guest)}">Check-out</a>`;
              action = `<div class="co-row-actions">${main}<a class="btn btn-sm" href="${link({ view: "extend", res: r.id })}" aria-label="Extend stay of ${esc(r.guest)}">Extend</a></div>`;
            }
            return `<tr>
              <td>${esc(r.id)}</td><td>${esc(r.guest)}</td><td>${esc(r.room)}</td>
              <td>${esc(FD.fmt(r.depart))}, ${FD.CHECK_OUT_TIME.replace(" ", "")}</td>
              <td class="c">${FD.nightsBetween(r.arrive, r.depart)}</td>
              <td class="r">${peso(x.balance)}</td>
              <td>${status}</td><td class="note">${esc(x.note) || "-"}</td><td>${action}</td></tr>`;
          }).join("")
        : `<tr><td colspan="9" class="empty">${q ? "No guest matches that search." : "No guests are due to check out on this date."}</td></tr>`;
    }
    const move = (n) => { date = FD.addDays(date, n); render(); };
    $("prevDay").addEventListener("click", () => move(-1));
    $("nextDay").addEventListener("click", () => move(1));
    $("dateIn").addEventListener("change", (e) => { if (e.target.value) { date = e.target.value; render(); } });
    $("q").addEventListener("input", render);
    const openPicker = () => { try { $("dateIn").showPicker(); } catch (e) { $("dateIn").focus(); } };
    $("dateTxt").addEventListener("click", openPicker);
    $("calBtn").addEventListener("click", openPicker);
    render();
  }

  /* ======================================================================
     2. SUMMARY
     ====================================================================== */
  function summaryView() {
    const first = FD.summary(resId, mins());
    if (!first || !["checked-in", "checked-out"].includes(first.res.status)) return missing();
    show("summary", "Payment");

    function render() {
      const s = FD.summary(resId, mins());
      const r = s.res;
      const out = r.status === "checked-out";
      const nowOut = !out && s.late.late ? timeText(mins()) : FD.CHECK_OUT_TIME;
      $("sFacts").innerHTML = stayFacts(r, [], nowOut);
      $("sClock").textContent = clockText(mins());
      $("sLate").textContent = out ? "" : s.late.pastSix
        ? "Past 6 PM: one more night applies. The Admin decides."
        : s.late.late ? `Late check-out: ${peso(FD.LATE_FEE)} applies until 6 PM.`
        : "Check-out is at 12:00 noon. A late stay costs " + peso(FD.LATE_FEE) + " until 6 PM.";
      $("sRows").innerHTML = billRows(s.items);
      $("sTotals").innerHTML = `<div class="line total"><span>Total</span><span>${peso(s.total)}</span></div>`
        + (s.balance > 0 ? `<div class="line due"><span>Balance due</span><span>${peso(s.balance)}</span></div>` : "");

      const msg = $("sMsg");
      msg.className = "msg";
      msg.textContent = "";
      $("sPay").hidden = out || s.balance <= 0 || s.late.pastSix;
      $("sProceed").hidden = out || (s.balance > 0 && !s.late.pastSix);
      $("sProceed").disabled = s.late.pastSix;
      $("sExtend").hidden = out;
      $("sPay").href = link({ view: "pay", res: r.id });
      $("sPay").textContent = `Pay balance (${peso(s.balance)})`;
      $("sExtend").href = link({ view: "extend", res: r.id });
      $("sActT").textContent = out ? "Checked out" : s.late.pastSix ? "Past 6 PM" : s.balance > 0 ? "Balance due" : "Ready to check-out";
      if (out) msg.textContent = `Checked out from Room ${r.room}.`;
      else if (s.late.pastSix) { msg.className = "msg error"; msg.textContent = "Check-out is blocked until the Admin decides. You can extend the stay instead."; }
      else if (s.balance > 0) { msg.className = "msg error"; msg.textContent = "The guest still has a balance. Collect it before checking out."; }
    }

    $("sProceed").addEventListener("click", () => {
      const out = FD.checkOut(resId, mins());
      if (!out.ok) {
        $("sMsg").className = "msg error";
        $("sMsg").textContent = out.error;
        return;
      }
      $("doneTitle").textContent = "Checked out";
      $("doneText").textContent = `${out.reservation.guest} has checked out of Room ${out.reservation.room}. The room is marked for cleaning.`;
      $("doneDialog").showModal();
      render();
    });
    $("sPrint").addEventListener("click", () => window.print());
    render();
    if (fakeMins === null) setInterval(() => { if (!$("doneDialog").open) render(); }, 30000);
  }

  /* ======================================================================
     3. PAY BALANCE
     ====================================================================== */
  function payView() {
    const s = FD.summary(resId, mins());
    if (!s || s.res.status !== "checked-in") return missing();
    if (s.balance <= 0) { location.replace(link({ view: "summary", res: resId })); return; }
    show("pay", "Payment");
    const r = s.res;
    const due = s.unpaid;
    $("pWho").textContent = `${r.guest} | Room ${r.room} | ${r.id}`;
    $("pRows").innerHTML = due.map((c) => `
      <tr><td>${esc(c.label)}${c.ref ? ` <small class="ref">${esc(c.ref)}</small>` : ""}</td><td>${esc(c.source)}</td><td class="r">${peso(c.amount)}</td></tr>`).join("");
    $("pTotals").innerHTML = `<div class="line total"><span>Total due</span><span>${peso(s.balance)}</span></div>`;

    const receipt = (paid) => {
      $("pReceipt").innerHTML = due.map((c) => `<div class="line"><span>${esc(c.label)}</span><span>${peso(c.amount)}</span></div>`).join("")
        + `<div class="line sep"><span>Paid:</span><span>${peso(paid ? paid.paid : 0)}</span></div>`
        + `<div class="line"><span>Method</span><span>${paid ? esc(paid.method) : "-"}</span></div>`
        + `<div class="line"><span>Balance</span><span>${peso(paid ? 0 : s.balance)}</span></div>`
        + (paid ? `<div class="line"><span>Receipt No.</span><span>${esc(paid.receipt)}</span></div>` : "");
    };
    receipt(null);

    mountPay($("payHostBal"), {
      onPaid: (method) => {
        const out = FD.payBalance(r.id, method, mins());
        if (!out.ok) {
          $("pMsg").className = "msg error";
          $("pMsg").textContent = out.error;
          return false;
        }
        receipt(out);
        $("pMsg").className = "msg";
        $("pMsg").textContent = `Payment recorded. Receipt ${out.receipt}.`;
        $("pPrint").disabled = false;
        const go = $("pContinue");
        go.href = link({ view: "summary", res: r.id });
        go.removeAttribute("aria-disabled");
        return true;
      },
    });
    $("pPrint").addEventListener("click", () => window.print());
    $("pContinue").addEventListener("click", (e) => { if ($("pContinue").getAttribute("aria-disabled")) e.preventDefault(); });
    $("pContinue").href = "#";
  }

  /* ======================================================================
     4. EXTEND STAY
     ====================================================================== */
  function extendView() {
    const first = FD.extendQuote(resId, 1);
    if (!first) return missing();
    const r = first.res;
    let nights = Math.min(FD.MAX_EXTEND, Math.max(1, parseInt(params.get("nights"), 10) || 1));

    function render() {
      const q = FD.extendQuote(resId, nights);
      const clash = q.conflict;
      show("extend", clash ? "Extend Stay : Room Transfer" : "Extend Stay");
      $("exGrid").className = "co-grid " + (clash ? "co-g-conflict" : "co-g-extend");
      $("exSummary").hidden = !!clash;
      $("exNormal").hidden = !!clash;
      $("exConflict").hidden = !clash;

      $("exFacts").innerHTML = facts([
        ["Guest", esc(r.guest)], ["Guest ID", esc(r.guestId)], ["Reservation", esc(r.id)],
        ["Room", `${esc(r.room)}, ${esc(r.type)}`],
        ["Stay", `${esc(FD.fmt(r.arrive))}, ${FD.CHECK_IN_TIME}<br>${esc(FD.fmt(r.depart))}, ${FD.CHECK_OUT_TIME}`],
        ["Nights", FD.nightsBetween(r.arrive, r.depart)],
        ["Paid so far", `<span class="big">${peso(q.paidSoFar)}</span>`],
      ]);
      $("nightsIn").value = q.nights;
      $("nMinus").disabled = q.nights <= 1;
      $("nPlus").disabled = q.nights >= q.maxNights;
      $("newOut").value = `${FD.fmt(q.newOut)}, ${FD.CHECK_OUT_TIME}`;
      $("stripTitle").textContent = `Room ${r.room}: Nights`;
      $("strip").innerHTML = q.strip.map((n) => `
        <div class="night ${n.state}"><b>${esc(FD.fmt(n.date))}</b><span>${n.state === "free" ? "Available" : esc(n.who)}</span></div>`).join("");

      if (clash) {
        $("exNote").textContent = `Another guest arrives on ${FD.fmt(clash.arrive)} at ${FD.CHECK_IN_TIME}.`;
        $("exSameType").textContent = `Same room type (${r.type}) and the same rate.`;
        $("exChoose").href = `room-transfer.html?res=${encodeURIComponent(r.id)}&mode=extend&nights=${q.nights}`;
      } else {
        const c = q.charge;
        $("exRows").innerHTML = `
          <tr><td>${esc(r.type)} x ${q.nights} night${q.nights > 1 ? "s" : ""}</td><td class="r">${peso(c.room)}</td></tr>
          <tr><td>Loyalty ${Math.round(c.loyaltyPct * 100)}% (room only)</td><td class="r">${peso(-c.loyalty)}</td></tr>
          <tr><td>Service charge 10%</td><td class="r">${peso(c.service)}</td></tr>
          <tr><td>VAT 12%</td><td class="r">${peso(c.vat)}</td></tr>`;
        $("exTotals").innerHTML = `<div class="line total"><span>Amount to pay</span><span>${peso(c.total)}</span></div>`;
        $("exSumFacts").innerHTML = facts([
          ["Nights added", q.nights], ["Room", `${esc(r.room)} (unchanged)`], ["New check-out", `${esc(FD.fmt(q.newOut))}, ${FD.CHECK_OUT_TIME}`],
        ]);
        $("exPay").href = link({ view: "extend-pay", res: r.id, nights: q.nights });
        $("exCancel").href = link({ view: "summary", res: r.id });
      }
      $("exBack").href = link({});
      const keep = new URLSearchParams(location.search);
      keep.set("nights", q.nights);
      history.replaceState(null, "", "?" + keep);
    }
    $("nMinus").addEventListener("click", () => { nights = Math.max(1, nights - 1); render(); });
    $("nPlus").addEventListener("click", () => { nights = Math.min(FD.MAX_EXTEND, nights + 1); render(); });
    render();
  }

  /* ======================================================================
     5. EXTEND PAYMENT
     ====================================================================== */
  function extendPayView() {
    const q = FD.extendQuote(resId, params.get("nights"));
    if (!q) return missing();
    const r = q.res;
    const toRoom = params.get("room") ? Number(params.get("room")) : null;
    const reason = params.get("reason") || "";
    const back = toRoom
      ? `room-transfer.html?res=${encodeURIComponent(r.id)}&mode=extend&nights=${q.nights}`
      : link({ view: "extend", res: r.id, nights: q.nights });
    show("extend-pay", "Payment : Extend Stay");
    $("xpCancel").href = link({ view: "extend", res: r.id, nights: q.nights });
    $("xpBack").href = back;

    let method = "Cash";
    let paid = false;
    let saved = null;
    const c = q.charge;
    const receipt = () => {
      $("xpReceipt").innerHTML = `
        <div class="line head"><span>Receipt No. ${esc(saved ? saved.receipt : FD.peekReceipt())}</span><span>${esc(new Date().toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }))}</span></div>
        <div class="line"><span>Reservation No. :</span><b>${esc(r.id)}</b></div>
        <div class="line"><span>Guest Name:</span><b>${esc(r.guest)}</b></div>
        ${toRoom ? `<div class="line"><span>Room No. :</span><b>${toRoom}</b></div>` : ""}
        <div class="line sep"><span>Room ${peso(c.rate)} x ${q.nights}</span><span>${peso(c.room)}</span></div>
        <div class="line"><span>Loyalty ${Math.round(c.loyaltyPct * 100)}%</span><span>${peso(-c.loyalty)}</span></div>
        <div class="line"><span>Extra guest</span><span>${peso(c.extra)}</span></div>
        <div class="line"><span>Net amount</span><span>${peso(c.net)}</span></div>
        <div class="line"><span>Service 10%</span><span>${peso(c.service)}</span></div>
        <div class="line"><span>VAT 12%</span><span>${peso(c.vat)}</span></div>
        <div class="line"><span>Mode of Payment</span><span>${paid ? esc(method) : "-"}</span></div>
        <div class="line total"><span>Total</span><span>${peso(c.total)}</span></div>`;
    };
    receipt();

    if (q.conflict && !toRoom) {
      $("xpMsg").className = "msg error";
      $("xpMsg").textContent = `Room ${r.room} is booked by ${q.conflict.guest} from ${FD.fmt(q.conflict.arrive)}. Go back and choose another room.`;
      $("xpConfirm").hidden = true;
      return;
    }

    mountPay($("payHostExt"), {
      onMethod: (m) => { method = m; },
      onPaid: (m) => {
        method = m;
        paid = true;
        receipt();
        $("xpConfirm").disabled = false;
        $("xpPrint").disabled = false;
        $("xpReprint").disabled = false;
        $("xpMsg").className = "msg";
        $("xpMsg").textContent = "Payment received. Confirm the extension to save it.";
        return true;
      },
    });

    $("xpConfirm").addEventListener("click", () => {
      const out = FD.extend(r.id, q.nights, { toRoom, reason, method });
      if (!out.ok) {
        $("xpMsg").className = "msg error";
        $("xpMsg").textContent = out.error;
        return;
      }
      saved = out;
      receipt();
      $("xpConfirm").disabled = true;
      $("xpCancel").setAttribute("aria-disabled", "true");
      $("xpCancel").style.pointerEvents = "none";
      const go = $("xpSummary");
      go.href = link({ view: "summary", res: r.id });
      go.removeAttribute("aria-disabled");
      $("doneTitle").textContent = "Extension confirmed";
      $("doneText").textContent = out.moved
        ? `The guest's stay has been extended and moved to Room ${out.room}.`
        : "The guest's stay has been extended";
      $("doneDialog").showModal();
      $("xpMsg").className = "msg";
      $("xpMsg").textContent = `Extension saved. New check-out: ${FD.fmt(out.newOut)}, ${FD.CHECK_OUT_TIME}.`;
    });
    $("xpSummary").addEventListener("click", (e) => { if ($("xpSummary").getAttribute("aria-disabled")) e.preventDefault(); });
    $("xpPrint").addEventListener("click", () => window.print());
    $("xpReprint").addEventListener("click", () => window.print());
  }

  /* ---------- Start ---------- */
  $("doneLink").href = link({});
  try {
    ({ list: listView, summary: summaryView, pay: payView, extend: extendView, "extend-pay": extendPayView }[view] || listView)();
  } catch (err) {
    console.error(err);
    const box = document.createElement("p");
    box.className = "msg error";
    box.textContent = "Something went wrong loading this page: " + err.message;
    document.querySelector("main").prepend(box);
  }
})();
