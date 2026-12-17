/* hk.js - Housekeeping module (Cleaning Status, Repair Requests, Incident Reports, Lost & Found).
   Needs frontdesk-data.js with FrontDesk.rooms() and FrontDesk.setRoomStatus() (see the 2-line patch).
   Its own data lives in localStorage "oakhaven_housekeeping_v1"; room status is shared with Check-in / Check-out. */
(() => {
  "use strict";
  const FD = window.FrontDesk;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const page = document.body.dataset.page;
  const STAFF = ["Joy", "Ken", "Joel", "Mia"];
  const URG = ["Emergency", "High", "Normal", "Low"];
  const PER = 8;
  const KEY = "oakhaven_housekeeping_v1";
  const iso = () => new Date().toISOString();
  const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const clock = (d = new Date()) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const when = (s) => { const d = new Date(s); return (d.toDateString() === new Date().toDateString() ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", ") + clock(d); };
  const pad = (n, w = 2) => String(n).padStart(w, "0");

  /* ---------- storage ---------- */
  const seed = () => ({
    n: { CL: 0, REP: 14, INC: 6, LF: 45 }, draft: {}, tasks: [],
    repairs: [
      { id: "REP-14", room: 202, item: "Aircon not cooling", category: "Appliance", desc: "Not cooling, makes noise", urgency: "High", status: "In Progress", assigned: "Joel", oos: false, by: "Ana R.", at: ago(2), hist: [[ago(2), "Submitted by Ana R."], [ago(1.8), "Assigned to Joel"]] },
      { id: "REP-13", room: 305, item: "Damaged chair", category: "Furniture", desc: "Leg is loose", urgency: "Normal", status: "Completed", assigned: "Joel", oos: false, by: "Ana R.", at: ago(30), hist: [[ago(30), "Submitted by Ana R."], [ago(26), "Completed"]] },
      { id: "REP-12", room: 402, item: "Lamp not working", category: "Electrical", desc: "Bedside lamp has no power", urgency: "Low", status: "Pending", assigned: "", oos: false, by: "Ana R.", at: ago(5), hist: [[ago(5), "Submitted by Ana R."]] },
      { id: "REP-11", room: 103, item: "Faucet leak", category: "Plumbing", desc: "Drips under the sink", urgency: "High", status: "Pending", assigned: "", oos: false, by: "Ana R.", at: ago(6), hist: [[ago(6), "Submitted by Ana R."]] },
      { id: "REP-10", room: 204, item: "TV remote", category: "Appliance", desc: "Remote missing", urgency: "Low", status: "Completed", assigned: "Ken", oos: false, by: "Ana R.", at: ago(50), hist: [[ago(50), "Submitted by Ana R."], [ago(48), "Completed"]] },
      { id: "REP-09", room: 405, item: "Door lock", category: "Facility", desc: "Lock jams", urgency: "Emergency", status: "In Progress", assigned: "Joel", oos: true, by: "Ana R.", at: ago(8), hist: [[ago(8), "Submitted by Ana R."], [ago(7.5), "Assigned to Joel"]] },
    ],
    incidents: [
      { id: "INC-06", loc: "Lobby", room: null, type: "Injury", urgency: "High", status: "Resolved", details: "Guest slipped near the entrance", oos: false, at: ago(28), by: "Ana R." },
      { id: "INC-05", loc: "Room 402", room: 402, type: "Guest complaint", urgency: "Normal", status: "Resolved", details: "Noise complaint from next room", oos: false, at: ago(27), by: "Ana R." },
      { id: "INC-04", loc: "Pool area", room: null, type: "Damage", urgency: "Low", status: "Resolved", details: "Broken tile at the pool edge", oos: false, at: ago(70), by: "Ana R." },
      { id: "INC-03", loc: "Room 305", room: 305, type: "Hazard", urgency: "High", status: "Resolved", details: "Smoke smell in the room", oos: false, at: ago(96), by: "Ana R." },
      { id: "INC-02", loc: "Room 203", room: 203, type: "Damage", urgency: "High", status: "In Progress", details: "Broken glass near the window", oos: false, at: ago(3), by: "Ana R." },
    ],
    found: [
      { id: "LF-0045", desc: "Black wallet", cat: "Wallet / bag", where: "Room 104", date: FD.addDays(FD.today(), -1), time: "2:15 PM", by: "Joy", storage: "Front desk safe", status: "Registered", photo: null, inq: [] },
      { id: "LF-0044", desc: "Phone charger", cat: "Phone / electronics", where: "Room 305", date: FD.addDays(FD.today(), -2), time: "10:40 AM", by: "Ken", storage: "Housekeeping office", status: "Claimed", photo: null, inq: [{ name: "R. Cruz", contact: "0917 000 1111", at: ago(30) }] },
      { id: "LF-0043", desc: "Blue umbrella", cat: "Other", where: "Lobby", date: FD.addDays(FD.today(), -2), time: "6:05 PM", by: "Mia", storage: "Lost & found shelf", status: "Registered", photo: null, inq: [] },
      { id: "LF-0042", desc: "Reading glasses", cat: "Other", where: "Room 202", date: FD.addDays(FD.today(), -3), time: "9:20 AM", by: "Joy", storage: "Front desk safe", status: "Registered", photo: null, inq: [] },
      { id: "LF-0040", desc: "Passport holder", cat: "Documents / ID", where: "Room 104", date: FD.addDays(FD.today(), -5), time: "11:00 AM", by: "Joel", storage: "Admin office", status: "Closed", photo: null, inq: [] },
    ],
  });
  let mem = null;
  const get = () => {
    if (mem) return mem;
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.tasks && s.repairs && s.incidents && s.found) { s.draft = s.draft || {}; return (mem = s); } } catch (e) { /* fall through */ }
    return (mem = seed());
  };
  const put = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { toast("Could not save. Check the browser storage."); } };

  /* ---------- small UI helpers ---------- */
  function toast(text) {
    document.querySelector(".toast")?.remove();
    const t = document.createElement("div");
    t.className = "toast"; t.setAttribute("role", "status"); t.textContent = text;
    document.body.append(t);
    setTimeout(() => t.remove(), 4200);
  }
  const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;
  const SP = { Pending: "pending", "In Progress": "progress", Cleaned: "done", Ready: "available", Reported: "pending", Resolved: "done", Completed: "done", Registered: "progress", Claimed: "done", Closed: "muted" };
  const LABEL = { available: "Available", reserved: "Reserved", occupied: "Occupied", cleaning: "Cleaning", "out-of-service": "Out of Service" };
  const PILL = { available: "available", reserved: "reserved", occupied: "occupied", cleaning: "pending", "out-of-service": "out" };
  const roomPill = (st) => pill(PILL[st] || "muted", LABEL[st] || st);
  const tl = (steps, done) => `<ol class="tl">${steps.map(([a, b], i) => `<li class="${i < done ? "on" : ""}"><b>${esc(a)}</b><span>${esc(b || "")}</span></li>`).join("")}</ol>`;
  const chipRow = (list, cur) => list.map((x) => `<button type="button" class="chip${x === cur ? " on" : ""}" data-chip="${esc(x)}">${esc(x)}</button>`).join("");
  const cards = (list) => `<div class="sums">${list.map(([l, n, f]) => `<button type="button" class="sum" data-chip="${esc(f)}"><span>${esc(l)}</span><b>${n}</b><em>View &rsaquo;</em></button>`).join("")}</div>`;
  const radios = (name, opts, cur) => `<div class="opts">${opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<label class="opt"><input type="radio" name="${name}" value="${esc(v)}"${v === cur ? " checked" : ""}><span>${esc(l)}</span></label>`; }).join("")}</div>`;
  const roomSelect = (name, cur) => `<select name="${name}"><option value="">Select room</option>${FD.rooms().map((r) => `<option value="${r.no}"${String(r.no) === String(cur) ? " selected" : ""}>Room ${r.no} (${esc(r.type)})</option>`).join("")}</select>`;
  const pager = (total, pg) => { const pages = Math.max(1, Math.ceil(total / PER)); return `<div class="pager"><span>Showing ${total ? (pg - 1) * PER + 1 : 0}-${Math.min(total, pg * PER)} of ${total}</span><span>${pg > 1 ? `<button type="button" data-pg="${pg - 1}" aria-label="Previous page">&lsaquo;</button>` : ""}${Array.from({ length: pages }, (_, i) => `<button type="button" class="${i + 1 === pg ? "on" : ""}" data-pg="${i + 1}">${i + 1}</button>`).join("")}${pg < pages ? `<button type="button" data-pg="${pg + 1}" aria-label="Next page">&rsaquo;</button>` : ""}</span></div>`; };
  const hist = (rows) => `<ul class="hist">${rows.slice().reverse().map(([t, x]) => `<li><time>${esc(when(t))}</time> ${esc(x)}</li>`).join("")}</ul>`;
  const thumb = (file) => new Promise((ok) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(1, 240 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.7)); };
    img.onerror = () => ok(null);
    img.src = url;
  });

  /* ---------- rooms (shared with check-in / check-out) ---------- */
  const reservedSet = () => new Set(FD.arrivals().map((a) => a.room));
  const stateOf = (r, rs) => (r.status === "available" && rs.has(r.no) ? "reserved" : r.status);
  const roomInfo = (no) => FD.rooms().find((r) => r.no === Number(no));
  const setOos = (no) => { const r = roomInfo(no); if (!r || r.status === "occupied") return false; FD.setRoomStatus(Number(no), "out-of-service"); return true; };
  const release = (no, exceptId) => { // back to Available only if nothing else still holds the room
    const S = get(), r = roomInfo(no);
    const held = S.repairs.some((x) => x.room === no && x.oos && x.status !== "Completed" && x.id !== exceptId) || S.incidents.some((x) => x.room === no && x.oos && x.status !== "Resolved" && x.id !== exceptId);
    if (r && r.status === "out-of-service" && !held) FD.setRoomStatus(no, "available");
  };
  const tasksOf = (no) => get().tasks.filter((t) => t.room === no).sort((a, b) => b.at.localeCompare(a.at));
  const openTask = (no) => tasksOf(Number(no)).find((t) => t.status !== "Ready") || null;
  function sync() { // every room set to "cleaning" by check-out or transfer gets a task
    const S = get();
    FD.rooms().forEach((r) => {
      if (r.status === "cleaning" && !openTask(r.no)) S.tasks.push({ id: "CL-" + pad(++S.n.CL, 3), room: r.no, status: "Pending", assigned: "", rush: false, reason: "After check-out", note: "", at: iso(), since: iso(), msgs: [] });
    });
    put();
  }
  const rank = (x) => (x.t ? (x.t.rush ? 0 : 1) : x.ready === "Ready" ? 2 : x.st === "occupied" ? 3 : 4);
  function cleanRows() {
    const rs = reservedSet();
    return FD.rooms().map((r) => {
      const t = openTask(r.no), last = tasksOf(r.no)[0] || null, st = stateOf(r, rs);
      const ready = t ? (t.status === "Cleaned" ? "Awaiting inspection" : "Not ready") : st === "available" || st === "reserved" ? "Ready" : st === "occupied" ? "-" : "Not ready";
      return { no: r.no, floor: r.floor, type: r.type, st, t, cl: t ? t.status : "-", ready, upd: last ? last.at : null, assigned: t ? t.assigned : "" };
    }).sort((a, b) => rank(a) - rank(b) || a.no - b.no);
  }

  /* ---------- side menu ---------- */
  function side() {
    if (!$("side")) return;
    const S = get(), items = [
      ["housekeeping-dashboard.html", "Dashboard", "hkdash", 0],
      ["housekeeping.html", "Cleaning Status", "housekeeping", 0],
      ["repairs.html", "Repair Requests", "repairs", S.repairs.filter((r) => r.status !== "Completed").length],
      ["incidents.html", "Incident Reports", "incidents", S.incidents.filter((r) => r.status !== "Resolved").length],
      ["lost-found.html", "Lost &amp; Found", "found", 0],
    ];
    $("side").innerHTML = `<h3>HOUSEKEEPING</h3>` + items.map(([h, l, k, n]) => `<a href="${h}"${k === page ? ' aria-current="page"' : ""}>${l}${n ? `<span class="count">${n}</span>` : ""}</a>`).join("") + `<div class="me"><span class="av">AR</span><span><b>Ana R.</b>Receptionist</span></div>`;
  }

  /* ---------- generic list page ---------- */
  const ui = { f: "All", q: "", x: "all", pg: 1, sel: null };
  function listView(c) {
    $("view").innerHTML = `<div class="top"><h1>${c.title}</h1><a class="btn btn-dark" href="#new">+ ${c.action}</a></div>
      <div id="sums"></div>
      <section class="panel"><div class="tools"><input id="q" type="search" placeholder="${c.ph}" aria-label="${c.ph}" value="${esc(ui.q)}"><div id="chips"></div>${c.extra ? c.extra() : ""}</div>
      <h2>${c.h2}</h2><div class="scroll"><table><thead><tr>${c.cols.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody id="rows"></tbody></table></div><div id="pager"></div></section>
      <div id="detail"></div>`;
    const paint = () => {
      const all = c.items().filter((i) => c.match(i, ui));
      ui.pg = Math.min(ui.pg, Math.max(1, Math.ceil(all.length / PER)));
      $("sums").innerHTML = cards(c.cards());
      $("chips").innerHTML = chipRow(c.chips, ui.f);
      $("rows").innerHTML = all.slice((ui.pg - 1) * PER, ui.pg * PER).map((i) => `<tr data-key="${esc(c.key(i))}" class="${c.key(i) === ui.sel ? "sel" : ""}">${c.row(i)}</tr>`).join("") || `<tr><td class="none" colspan="${c.cols.length}">Nothing matches.</td></tr>`;
      $("pager").innerHTML = pager(all.length, ui.pg);
      $("detail").innerHTML = ui.sel ? c.detail(ui.sel) : "";
    };
    $("view").onclick = (e) => {
      const b = e.target.closest("[data-act]");
      if (b) {
        const k = b.dataset.key || ui.sel;
        if (b.dataset.act === "view") ui.sel = k; else if (c.act(b.dataset.act, k) === false) return;
        paint(); side();
        if (b.dataset.act === "view") $("detail").scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      const ch = e.target.closest("[data-chip]"); if (ch) { ui.f = ch.dataset.chip; ui.pg = 1; return paint(); }
      const pg = e.target.closest("[data-pg]"); if (pg) { ui.pg = +pg.dataset.pg; return paint(); }
      const tr = e.target.closest("tr[data-key]"); if (tr) { ui.sel = tr.dataset.key; paint(); }
    };
    $("view").oninput = (e) => { if (e.target.id === "q") { ui.q = e.target.value; ui.pg = 1; paint(); } };
    $("view").onchange = (e) => { if (e.target.id === "x") { ui.x = e.target.value; ui.pg = 1; paint(); } };
    paint();
  }
  const urgSelect = () => `<select id="x" aria-label="Urgency"><option value="all">Urgency: All</option>${URG.map((u) => `<option${u === ui.x ? " selected" : ""}>${u}</option>`).join("")}</select>`;
  const has = (s, q) => !q || s.toLowerCase().includes(q.toLowerCase());

  /* ================= CLEANING STATUS ================= */
  const cleaning = {
    title: "Cleaning Status", action: "Report room for cleaning", ph: "Search room or staff", h2: "Housekeeping tasks",
    cols: ["Room", "Room status", "Cleaning", "Assigned", "Updated", "Readiness", "Action"],
    chips: ["All", "Pending", "In Progress", "Cleaned", "Ready"],
    extra: () => `<select id="x" aria-label="Floor"><option value="all">Floor: All</option>${[...new Set(FD.rooms().map((r) => r.floor))].sort().map((f) => `<option value="${f}"${String(f) === ui.x ? " selected" : ""}>Floor ${f}</option>`).join("")}</select>`,
    items: cleanRows, key: (i) => String(i.no),
    cards: () => { const a = cleanRows(), n = (s) => a.filter((i) => i.cl === s).length; return [["Pending", n("Pending"), "Pending"], ["In Progress", n("In Progress"), "In Progress"], ["Cleaned: awaiting inspection", n("Cleaned"), "Cleaned"], ["Ready for check-in", a.filter((i) => i.ready === "Ready").length, "Ready"]]; },
    match: (i, u) => (u.f === "All" || (u.f === "Ready" ? i.ready === "Ready" : i.cl === u.f)) && (u.x === "all" || String(i.floor) === u.x) && has(`${i.no} ${i.assigned} ${i.type}`, u.q),
    row: (i) => `<td><b>${i.no}</b></td><td>${roomPill(i.st)}</td><td>${i.t ? pill(SP[i.cl], i.cl) : "-"}</td><td>${esc(i.assigned || "-")}</td><td>${i.upd ? esc(when(i.upd)) : "-"}</td><td>${i.ready}</td><td>${i.t && i.t.status === "Pending" && !i.t.rush ? `<button type="button" class="btn sm dark" data-act="rush" data-key="${i.no}">Rush</button>` : `<button type="button" class="btn sm" data-act="view" data-key="${i.no}">View</button>`}</td>`,
    detail: (k) => {
      const i = cleanRows().find((x) => String(x.no) === k); if (!i) return "";
      const t = i.t, arr = FD.arrivals().find((a) => a.room === i.no), n = t ? { Pending: 1, "In Progress": 2, Cleaned: 3 }[t.status] : 0;
      return `<section class="panel det"><div class="dethead"><div><h2>Room ${i.no}</h2><p>${esc(i.type)} | Floor ${i.floor}</p></div><div>${roomPill(i.st)} ${t && t.rush ? pill("u-Emergency", "Rush") : ""}</div></div>
        <div class="detgrid"><div>${t ? `<p class="lead">Reported ${esc(when(t.since))} | Cleaning: <b>${t.status}</b></p>${tl([["Pending", "Waiting for housekeeping"], ["In Progress", t.assigned ? "Cleaning by " + t.assigned : ""], ["Cleaned", "Admin inspection"], ["Available", arr ? "Next arrival " + FD.CHECK_IN_TIME : ""]], n)}${t.msgs && t.msgs.length ? `<h4>Messages</h4>${hist(t.msgs)}` : ""}` : `<p class="lead">No open cleaning task for this room.</p>`}</div>
        <div><p>${arr ? `Next arrival <b>${FD.CHECK_IN_TIME}</b><br>${esc(arr.id)} | ${esc(arr.guest)}` : "No arrival is waiting for this room."}</p>
        <div class="btnrow">${t ? `<button type="button" class="btn btn-dark" data-act="rush"${t.rush ? " disabled" : ""}>Mark as rush</button><button type="button" class="btn" data-act="msg">Message housekeeping</button><button type="button" class="btn sm ghost" data-act="adv">Advance status (demo)</button>` : `<a class="btn btn-dark" href="#new/${i.no}">Report for cleaning</a>`}</div></div></div></section>`;
    },
    act: (a, k) => {
      const t = openTask(k); if (!t) return;
      if (a === "rush") { t.rush = true; t.at = iso(); put(); toast(`Room ${k} marked as rush.`); }
      if (a === "msg") { const m = prompt(`Message for housekeeping about Room ${k}:`); if (m && m.trim()) { t.msgs = t.msgs || []; t.msgs.push([iso(), m.trim()]); put(); toast("Message sent to housekeeping."); } }
      if (a === "adv") { // demo of what housekeeping / admin do on their side
        const order = ["Pending", "In Progress", "Cleaned", "Ready"];
        t.status = order[order.indexOf(t.status) + 1]; t.at = iso();
        if (t.status === "In Progress" && !t.assigned) t.assigned = STAFF[Number(k) % STAFF.length];
        if (t.status === "Ready") FD.setRoomStatus(Number(k), "available");
        put(); toast(`Room ${k}: ${t.status}.`);
      }
    },
  };
  function cleanForm(pre) {
    let sel = pre ? Number(pre) : null, f = "All";
    $("view").innerHTML = `<div class="top"><h1>Report Room for Cleaning</h1><a class="btn" href="#">Back</a></div>
      <div class="two-col"><section class="panel"><h2>1. Select room</h2><div class="tools" id="rf"></div><div class="rgrid" id="grid"></div></section>
      <section class="panel"><h2>2. Cleaning request</h2><div class="chosen" id="chosen"></div>
      <div class="field"><span class="lab">Reason</span>${radios("reason", ["After check-out", "Stayover", "Spill / mess", "Guest request"], "After check-out")}</div>
      <div class="field"><span class="lab">Priority</span>${radios("prio", ["Normal", "Rush"], "Normal")}</div>
      <div class="field"><label for="note">Note for housekeeping</label><textarea id="note" maxlength="200" placeholder="e.g. guest arriving 2:00 PM"></textarea></div>
      <p class="msg-line" id="msg" role="alert"></p><div class="stack"><button type="button" class="btn btn-dark" id="go">Submit cleaning task</button><a class="btn" href="#">Cancel</a></div></section></div>`;
    const paint = () => {
      const rs = reservedSet(), list = FD.rooms().map((r) => ({ ...r, st: stateOf(r, rs) })).filter((r) => f === "All" || (f === "Occupied" && r.st === "occupied") || (f === "Available" && r.st === "available") || (f === "Out of Service" && r.st === "out-of-service"));
      $("rf").innerHTML = chipRow(["All", "Occupied", "Available", "Out of Service"], f);
      $("grid").innerHTML = list.map((r) => `<button type="button" class="rm ${PILL[r.st]}${r.no === sel ? " on" : ""}" data-room="${r.no}"><b>${r.no}</b><span>${LABEL[r.st]}</span></button>`).join("") || `<p>No rooms.</p>`;
      const r = sel && roomInfo(sel);
      $("chosen").innerHTML = r ? `<b>Room ${r.no}</b>${esc(r.type)} | Floor ${r.floor} ${roomPill(stateOf(r, rs))}` : "Select a room on the left.";
    };
    $("view").onclick = (e) => {
      const ch = e.target.closest("[data-chip]"); if (ch) { f = ch.dataset.chip; return paint(); }
      const rm = e.target.closest("[data-room]"); if (rm) { sel = +rm.dataset.room; $("msg").textContent = ""; return paint(); }
      if (e.target.id !== "go") return;
      const r = sel && roomInfo(sel), reason = document.querySelector("[name=reason]:checked").value, err = !r ? "Select a room first." : openTask(sel) ? `Room ${sel} already has an open cleaning task.` : r.status === "occupied" && reason === "After check-out" ? "This room still has a guest. Choose Stayover or Guest request." : "";
      if (err) { $("msg").textContent = err; return; }
      const S = get();
      S.tasks.push({ id: "CL-" + pad(++S.n.CL, 3), room: sel, status: "Pending", assigned: "", rush: document.querySelector("[name=prio]:checked").value === "Rush", reason, note: $("note").value.trim(), at: iso(), since: iso(), msgs: [] });
      if (r.status === "available") FD.setRoomStatus(sel, "cleaning"); // occupied / out-of-service rooms keep their status
      put(); toast(`Cleaning task submitted for Room ${sel}.`); ui.sel = String(sel); location.hash = "";
    };
    $("view").oninput = $("view").onchange = null;
    paint();
  }

  /* ================= REPAIR REQUESTS ================= */
  const repairs = {
    title: "Repair Requests", action: "New repair request", ph: "Search room or item", h2: "Requests",
    cols: ["Req ID", "Room", "Item", "Urgency", "Status", "Assigned", "Room status", "Action"],
    chips: ["All", "Pending", "In Progress", "Completed"], extra: urgSelect,
    items: () => get().repairs.slice().sort((a, b) => b.at.localeCompare(a.at)), key: (i) => i.id,
    cards: () => { const r = get().repairs, n = (s) => r.filter((x) => x.status === s).length; return [["Pending", n("Pending"), "Pending"], ["In Progress", n("In Progress"), "In Progress"], ["Completed", n("Completed"), "Completed"], ["Out of service", r.filter((x) => x.oos && x.status !== "Completed").length, "Out of service"]]; },
    match: (i, u) => (u.f === "All" || (u.f === "Out of service" ? i.oos && i.status !== "Completed" : i.status === u.f)) && (u.x === "all" || i.urgency === u.x) && has(`${i.id} ${i.room} ${i.item}`, u.q),
    row: (i) => `<td>${i.id}</td><td>${i.room}</td><td>${esc(i.item)}</td><td>${pill("u-" + i.urgency, i.urgency)}</td><td>${pill(SP[i.status], i.status)}</td><td>${esc(i.assigned || "-")}</td><td>${i.oos && i.status !== "Completed" ? pill("out", "Out of Service") : pill("available", "Available")}</td><td><button type="button" class="btn sm" data-act="view" data-key="${i.id}">View</button></td>`,
    detail: (k) => {
      const i = get().repairs.find((x) => x.id === k); if (!i) return "";
      return `<section class="panel det"><div class="dethead"><div><h2>${i.id}: Room ${i.room}</h2><p>${esc(i.item)} | ${esc(i.category)}</p></div><div>${pill("u-" + i.urgency, i.urgency)} ${i.oos && i.status !== "Completed" ? pill("out", "Out of Service") : ""}</div></div>
        <div class="detgrid"><div>${tl([["Pending", "Sent to Admin"], ["In Progress", i.assigned ? "Assigned to " + i.assigned : ""], ["Completed", ""]], { Pending: 1, "In Progress": 2, Completed: 3 }[i.status])}<p>${esc(i.desc)}</p></div>
        <div><h4>History</h4>${hist(i.hist)}<div class="btnrow"><button type="button" class="btn" data-act="ask">Ask Admin about availability</button><button type="button" class="btn" data-act="informed"${i.informed ? " disabled" : ""}>Mark guest informed</button><button type="button" class="btn" data-act="note">Add note</button><button type="button" class="btn sm ghost" data-act="adv"${i.status === "Completed" ? " disabled" : ""}>Advance status (demo)</button></div></div></div></section>`;
    },
    act: (a, k) => {
      const i = get().repairs.find((x) => x.id === k); if (!i) return;
      if (a === "ask") { i.hist.push([iso(), "Asked Admin about room availability"]); toast("Admin has been asked."); }
      if (a === "informed") { i.informed = true; i.hist.push([iso(), "Guest informed"]); }
      if (a === "note") { const m = prompt("Add a note:"); if (!m || !m.trim()) return; i.hist.push([iso(), "Note: " + m.trim()]); }
      if (a === "adv") {
        if (i.status === "Pending") { i.status = "In Progress"; i.assigned = STAFF[2]; i.hist.push([iso(), "Assigned to " + i.assigned]); }
        else if (i.status === "In Progress") { i.status = "Completed"; i.hist.push([iso(), "Completed"]); if (i.oos) release(i.room, i.id); }
      }
      put();
    },
  };
  function draftBox(kind, f) { // restore a saved draft into the form
    const d = get().draft[kind]; if (!d) return;
    Object.entries(d).forEach(([k, v]) => { if (f.elements[k]) f.elements[k].value = v; });
    toast("Draft restored.");
  }
  function repairForm() {
    let photos = 0;
    const S = get();
    $("view").innerHTML = `<div class="top"><h1>New Repair Request</h1><a class="btn" href="#">Back</a></div>
      <form id="f" class="two-col"><section class="panel"><h2>Repair details</h2>
      <div class="grid2"><div class="field"><label for="room">Room</label>${roomSelect("room", "").replace("<select", '<select id="room" required')}</div><div class="field"><label>Reported by (auto)</label><input value="Ana R." readonly></div><div class="field"><label>Date and time (auto)</label><input value="${esc(when(iso()))}" readonly></div></div>
      <div class="field"><span class="lab">Category</span>${radios("category", ["Furniture", "Appliance", "Plumbing", "Electrical", "Facility", "Other"], "Appliance")}</div>
      <div class="field"><label for="item">Item</label><input id="item" name="item" maxlength="60" required placeholder="e.g. Aircon not cooling"></div>
      <div class="field"><label for="desc">Description</label><textarea id="desc" name="desc" maxlength="300" required placeholder="What is wrong?"></textarea></div>
      <div class="field"><span class="lab">Urgency</span>${radios("urgency", URG, "Normal")}</div>
      <div class="field"><span class="lab">Photos (optional)</span><div class="btnrow"><button type="button" class="btn" id="upB">Upload photo</button><button type="button" class="btn" id="camB">Take photo</button><span id="pc" style="align-self:center">0 added</span></div><input type="file" id="up" accept="image/jpeg,image/png" multiple hidden><input type="file" id="cam" accept="image/*" capture="environment" hidden></div>
      <div class="field"><span class="lab">Room availability: can the room stay in use?</span>${radios("avail", [["keep", "Yes, keep room available"], ["oos", "No, set Out of Service"]], "keep")}</div></section>
      <section class="panel"><h2>Summary</h2><div id="sum"></div><p class="msg-line" id="msg" role="alert"></p><div class="stack"><button type="submit" class="btn btn-dark">Submit to Admin</button><button type="button" class="btn" id="draft">Save draft</button><a class="btn" href="#">Cancel</a></div></section></form>`;
    const f = $("f"), sum = () => { const d = Object.fromEntries(new FormData(f)); $("sum").innerHTML = `<dl><dt>Room</dt><dd>${d.room || "-"}</dd><dt>Category</dt><dd>${esc(d.category)}</dd><dt>Item</dt><dd>${esc(d.item || "-")}</dd><dt>Urgency</dt><dd>${d.urgency}</dd><dt>Photos</dt><dd>${photos} added</dd></dl>${d.avail === "oos" && d.room ? `<div class="oosbar">Room ${d.room} Out of Service</div>` : ""}`; };
    draftBox("repair", f);
    f.addEventListener("input", sum); f.addEventListener("change", sum);
    const count = (e) => { photos += e.target.files.length; e.target.value = ""; $("pc").textContent = photos + " added"; sum(); };
    $("upB").onclick = () => $("up").click(); $("camB").onclick = () => $("cam").click(); $("up").onchange = $("cam").onchange = count;
    $("draft").onclick = () => { S.draft.repair = Object.fromEntries(new FormData(f)); put(); toast("Draft saved."); };
    f.onsubmit = (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f)), no = +d.room;
      let oos = d.avail === "oos", note = "";
      if (oos && !setOos(no)) { oos = false; note = ` Room ${no} has a guest inside, so it was not set Out of Service. Transfer the guest first.`; }
      const id = "REP-" + pad(++S.n.REP);
      S.repairs.push({ id, room: no, item: d.item.trim(), category: d.category, desc: d.desc.trim(), urgency: d.urgency, status: "Pending", assigned: "", oos, by: "Ana R.", at: iso(), photos, hist: [[iso(), "Submitted by Ana R."], [iso(), "Sent to Admin"]] });
      delete S.draft.repair; put(); toast(`${id} sent to Admin.${note}`); ui.sel = id; location.hash = "";
    };
    $("view").onclick = $("view").oninput = $("view").onchange = null;
    sum();
  }

  /* ================= INCIDENT REPORTS ================= */
  const incidents = {
    title: "Incident Reports", action: "Report incident", ph: "Search room or incident", h2: "Reports",
    cols: ["ID", "Location", "Type", "Urgency", "Status", "Time", "Room status", "Action"],
    chips: ["All", "Reported", "In Progress", "Resolved"], extra: urgSelect,
    items: () => get().incidents.slice().sort((a, b) => b.at.localeCompare(a.at)), key: (i) => i.id,
    cards: () => { const r = get().incidents, n = (s) => r.filter((x) => x.status === s).length; return [["Reported", n("Reported"), "Reported"], ["In Progress", n("In Progress"), "In Progress"], ["Resolved", n("Resolved"), "Resolved"], ["Out of service", r.filter((x) => x.oos && x.status !== "Resolved").length, "Out of service"]]; },
    match: (i, u) => (u.f === "All" || (u.f === "Out of service" ? i.oos && i.status !== "Resolved" : i.status === u.f)) && (u.x === "all" || i.urgency === u.x) && has(`${i.id} ${i.loc} ${i.type}`, u.q),
    row: (i) => `<td>${i.id}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${pill("u-" + i.urgency, i.urgency)}</td><td>${pill(SP[i.status], i.status)}</td><td>${esc(when(i.at))}</td><td>${i.room ? (i.oos && i.status !== "Resolved" ? pill("out", "Out of Service") : pill("available", "Available")) : "-"}</td><td><button type="button" class="btn sm" data-act="view" data-key="${i.id}">View</button></td>`,
    detail: (k) => {
      const i = get().incidents.find((x) => x.id === k); if (!i) return "";
      const steps = [["Reported", when(i.at)], ...(i.oos ? [["Room set Out of Service", ""]] : []), ["Admin notified", ""], ["Response in progress", ""], ["Verified and cleared", ""]];
      const done = i.status === "Resolved" ? steps.length : i.status === "In Progress" ? steps.length - 1 : steps.length - 2;
      return `<section class="panel det"><div class="dethead"><div><h2>${i.id}: ${esc(i.loc)}</h2><p>${esc(i.type)} | Reported by ${esc(i.by)}, ${esc(when(i.at))}</p></div><div>${pill("u-" + i.urgency, i.urgency)} ${i.oos && i.status !== "Resolved" ? pill("out", "Out of Service") : ""}</div></div>
        <div class="detgrid"><div>${tl(steps, done)}</div><div><p>${esc(i.details)}</p>${i.log && i.log.length ? `<h4>Updates</h4>${hist(i.log)}` : ""}<div class="btnrow"><button type="button" class="btn" data-act="upd">Add update</button>${i.room ? `<a class="btn btn-dark" href="housekeeping.html?room=${i.room}">Open room ${i.room} record</a>` : ""}<button type="button" class="btn sm ghost" data-act="adv"${i.status === "Resolved" ? " disabled" : ""}>Advance status (demo)</button></div></div></div></section>`;
    },
    act: (a, k) => {
      const i = get().incidents.find((x) => x.id === k); if (!i) return;
      i.log = i.log || [];
      if (a === "upd") { const m = prompt("Add an update:"); if (!m || !m.trim()) return; i.log.push([iso(), m.trim()]); }
      if (a === "adv") {
        i.status = i.status === "Reported" ? "In Progress" : "Resolved";
        i.log.push([iso(), i.status === "Resolved" ? "Verified and cleared" : "Response in progress"]);
        if (i.status === "Resolved" && i.oos) release(i.room, i.id);
      }
      put();
    },
  };
  function incidentForm() {
    let photos = 0;
    const S = get();
    $("view").innerHTML = `<div class="top"><h1>Report Incident</h1><a class="btn" href="#">Back</a></div>
      <form id="f" class="two-col"><section class="panel"><h2>Incident details</h2>
      <div class="field"><span class="lab">Type</span>${radios("type", ["Hazard", "Damage", "Injury", "Fire / emergency", "Guest complaint", "Other"], "Hazard")}</div>
      <div class="field"><span class="lab">Location</span>${radios("where", ["Room", "Hotel area"], "Room")}</div>
      <div class="grid2"><div class="field" id="roomF"><label for="room">Room</label>${roomSelect("room", "").replace("<select", '<select id="room"')}</div><div class="field" id="areaF" hidden><label for="area">Hotel area</label><input id="area" name="area" maxlength="60" placeholder="e.g. Lobby, pool area"></div><div class="field"><label for="guest">Guest (optional)</label><input id="guest" name="guest" maxlength="60" placeholder="Guest name"></div></div>
      <div class="field"><span class="lab">Urgency</span>${radios("urgency", URG, "Normal")}</div>
      <div class="field"><label for="details">Details</label><textarea id="details" name="details" maxlength="400" required placeholder="What happened?"></textarea></div>
      <div class="field"><span class="lab">Photos (optional)</span><div class="btnrow"><button type="button" class="btn" id="upB">Upload photo</button><button type="button" class="btn" id="camB">Take photo</button><span id="pc" style="align-self:center">0 added</span></div><input type="file" id="up" accept="image/jpeg,image/png" multiple hidden><input type="file" id="cam" accept="image/*" capture="environment" hidden></div></section>
      <section class="panel"><h2>Report summary</h2><div id="sum"></div><p class="msg-line" id="msg" role="alert"></p><div class="stack"><button type="submit" class="btn btn-dark" id="sub">Submit report</button><button type="button" class="btn" id="draft">Save draft</button><a class="btn" href="#">Cancel</a></div></section></form>
      <dialog id="dlg" aria-labelledby="dt"><h2 id="dt">Submit this incident?</h2><p id="dp"></p><p id="dn"></p><div class="btnrow"><button type="button" class="btn" id="no">No, go back</button><button type="button" class="btn btn-dark" id="yes">Yes, submit report</button></div></dialog>`;
    const f = $("f"), val = () => Object.fromEntries(new FormData(f));
    const oosOn = (d) => d.where === "Room" && d.room && (d.urgency === "Emergency" || d.urgency === "High");
    const loc = (d) => (d.where === "Room" ? (d.room ? "Room " + d.room : "") : d.area.trim());
    const sum = () => {
      const d = val(); $("roomF").hidden = d.where !== "Room"; $("areaF").hidden = d.where === "Room"; $("room").required = d.where === "Room"; $("area").required = d.where !== "Room";
      $("sub").textContent = oosOn(d) ? "Submit and set Out of Service" : "Submit report";
      $("sum").innerHTML = `<dl><dt>Location</dt><dd>${esc(loc(d) || "-")}</dd><dt>Type</dt><dd>${esc(d.type)}</dd><dt>Urgency</dt><dd>${d.urgency}</dd><dt>Reported by</dt><dd>Ana R.</dd><dt>Date and time</dt><dd>${esc(when(iso()))}</dd><dt>Photos</dt><dd>${photos} added</dd></dl>${oosOn(d) ? `<div class="oosbar">Room ${d.room} will be Out of Service</div>` : ""}<p>Admin is notified automatically.</p>`;
    };
    draftBox("incident", f);
    f.addEventListener("input", sum); f.addEventListener("change", sum);
    const count = (e) => { photos += e.target.files.length; e.target.value = ""; $("pc").textContent = photos + " added"; sum(); };
    $("upB").onclick = () => $("up").click(); $("camB").onclick = () => $("cam").click(); $("up").onchange = $("cam").onchange = count;
    $("draft").onclick = () => { S.draft.incident = val(); put(); toast("Draft saved."); };
    f.onsubmit = (e) => { e.preventDefault(); const d = val(); $("dp").textContent = `${d.type} | ${loc(d)} (${d.urgency})`; $("dn").textContent = oosOn(d) ? `Room ${d.room} is set to Out of Service and the Admin is notified.` : "The Admin is notified."; $("dlg").showModal(); };
    $("no").onclick = () => $("dlg").close();
    $("yes").onclick = () => {
      const d = val(), no = d.where === "Room" ? +d.room : null;
      let oos = oosOn(d), note = "";
      if (oos && !setOos(no)) { oos = false; note = ` Room ${no} has a guest inside, so it was not set Out of Service. Transfer the guest first.`; }
      const id = "INC-" + pad(++S.n.INC);
      S.incidents.push({ id, loc: loc(d), room: no, type: d.type, urgency: d.urgency, status: "Reported", details: d.details.trim() + (d.guest.trim() ? ` (Guest: ${d.guest.trim()})` : ""), oos, at: iso(), by: "Ana R.", photos, log: [] });
      delete S.draft.incident; put(); $("dlg").close(); toast(`${id} reported. Admin notified.${note}`); ui.sel = id; location.hash = "";
    };
    $("view").onclick = $("view").oninput = $("view").onchange = null;
    sum();
  }

  /* ================= LOST & FOUND ================= */
  const CATS = ["Wallet / bag", "Phone / electronics", "Clothing", "Jewelry", "Documents / ID", "Other"];
  const STORE = ["Front desk safe", "Housekeeping office", "Lost & found shelf", "Admin office"];
  const thumbBox = (i, sm) => `<div class="photo${sm ? " sm" : ""}"${i.photo ? ` style="background-image:url(${i.photo})"` : ""}>${i.photo ? "" : "No photo"}</div>`;
  const found = {
    title: "Lost & Found", action: "Register found item", ph: "Search description, room or date", h2: "Found items",
    cols: ["Photo", "ID", "Description", "Found where", "Date", "Status", "Action"],
    chips: ["All", "Registered", "Claimed", "Closed"],
    extra: () => `<select id="x" aria-label="Category"><option value="all">Category: All</option>${CATS.map((c) => `<option${c === ui.x ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>`,
    items: () => get().found.slice().sort((a, b) => b.id.localeCompare(a.id)), key: (i) => i.id,
    cards: () => { const r = get().found, n = (s) => r.filter((x) => x.status === s).length; return [["Registered", n("Registered"), "Registered"], ["Claimed", n("Claimed"), "Claimed"], ["Closed", n("Closed"), "Closed"], ["All items", r.length, "All"]]; },
    match: (i, u) => (u.f === "All" || i.status === u.f) && (u.x === "all" || i.cat === u.x) && has(`${i.id} ${i.desc} ${i.where} ${FD.fmt(i.date)}`, u.q),
    row: (i) => `<td>${thumbBox(i, true)}</td><td>${i.id}</td><td>${esc(i.desc)}</td><td>${esc(i.where)}</td><td>${esc(FD.fmt(i.date))}</td><td>${pill(SP[i.status], i.status)}</td><td><button type="button" class="btn sm" data-act="view" data-key="${i.id}">View</button></td>`,
    detail: (k) => {
      const i = get().found.find((x) => x.id === k); if (!i) return "";
      return `<section class="panel det"><div class="dethead"><div><h2>${i.id}: ${esc(i.desc)}</h2><p>${esc(i.cat)} | Stored: ${esc(i.storage)}</p></div><div>${pill(SP[i.status], i.status)}</div></div>
        <div class="detgrid"><div style="display:flex;gap:18px">${thumbBox(i)}<dl><dt>Found</dt><dd>${esc(i.where)}</dd><dt>Date found</dt><dd>${esc(FD.fmt(i.date))}, ${i.date.slice(0, 4)} ${esc(i.time)}</dd><dt>Found by</dt><dd>${esc(i.by)} (Housekeeping)</dd><dt>Status</dt><dd>${i.status}</dd></dl></div>
        <div><h4>Guest inquiry</h4>${i.inq.length ? hist(i.inq.map((q) => [q.at, `${q.name} | ${q.contact}`])) : ""}<div class="field"><label for="gn">Guest name</label><input id="gn" maxlength="60"></div><div class="field"><label for="gc">Contact number</label><input id="gc" maxlength="20" inputmode="tel"></div><p class="msg-line" id="gm" role="alert"></p>
        <div class="btnrow"><button type="button" class="btn btn-dark" data-act="inq">Log guest inquiry</button><a class="btn" href="#edit/${i.id}">Edit details</a><button type="button" class="btn" data-act="tag">Print tag</button>${i.status === "Registered" && i.inq.length ? `<button type="button" class="btn" data-act="claim">Mark claimed</button>` : ""}${i.status === "Claimed" ? `<button type="button" class="btn" data-act="close">Close record</button>` : ""}</div></div></div></section>`;
    },
    act: (a, k) => {
      const i = get().found.find((x) => x.id === k); if (!i) return;
      if (a === "inq") {
        const n = $("gn").value.trim(), c = $("gc").value.trim();
        if (!n || !/^[+\d][\d\s-]{6,19}$/.test(c)) { $("gm").textContent = "Enter the guest name and a valid contact number."; return false; }
        i.inq.push({ name: n, contact: c, at: iso() }); toast("Guest inquiry logged.");
      }
      if (a === "claim") i.status = "Claimed";
      if (a === "close") i.status = "Closed";
      if (a === "tag") {
        const w = window.open("", "_blank", "width=420,height=380"); if (!w) return toast("Allow pop-ups to print the tag.");
        w.document.write(`<title>${i.id}</title><body style="font:16px Arial;padding:24px"><h3>Oakhaven | Lost &amp; Found</h3><h1 style="margin:8px 0">${i.id}</h1><p><b>${esc(i.desc)}</b></p><p>Found: ${esc(i.where)}<br>Date: ${esc(FD.fmt(i.date))} ${esc(i.time)}<br>Found by: ${esc(i.by)}<br>Stored: ${esc(i.storage)}</p><script>print()<\/script>`);
        w.document.close(); return;
      }
      put();
    },
  };
  function foundForm(arg, mode) {
    const S = get(), edit = mode === "edit" ? S.found.find((x) => x.id === arg) : null;
    let photo = edit ? edit.photo : null, err = "";
    const id = edit ? edit.id : "LF-" + pad(S.n.LF + 1, 4), isRoom = !edit || /^Room /.test(edit.where);
    $("view").innerHTML = `<div class="top"><h1>${edit ? "Edit Found Item" : "Register Found Item"}</h1><a class="btn" href="#">Back</a></div>
      <form id="f" class="two-col"><section class="panel"><h2>Item details</h2>
      <div class="field"><span class="lab">Photo</span><div style="display:flex;gap:16px;align-items:center"><div id="ph"></div><div class="btnrow" style="margin:0"><button type="button" class="btn" id="upB">Upload photo</button><button type="button" class="btn" id="camB">Take photo</button></div></div><input type="file" id="up" accept="image/jpeg,image/png" hidden><input type="file" id="cam" accept="image/*" capture="environment" hidden></div>
      <div class="field"><label for="desc">Item description</label><input id="desc" name="desc" maxlength="80" required placeholder="e.g. Black wallet with cards"></div>
      <div class="field"><span class="lab">Category</span>${radios("cat", CATS, "Wallet / bag")}</div>
      <div class="field"><span class="lab">Found where</span>${radios("where", ["Room", "Hotel area"], isRoom ? "Room" : "Hotel area")}</div>
      <div class="grid2"><div class="field" id="roomF"><label for="room">Room</label>${roomSelect("room", "").replace("<select", '<select id="room"')}</div><div class="field" id="areaF" hidden><label for="area">Hotel area</label><input id="area" name="area" maxlength="60" placeholder="e.g. Lobby, pool area"></div><div class="field"><label for="date">Date found</label><input id="date" name="date" type="date" max="${FD.today()}" value="${FD.today()}" required></div><div class="field"><label for="time">Time found</label><input id="time" name="time" type="time" required></div></div>
      <div class="grid2"><div class="field"><label for="by">Found by (housekeeping staff)</label><select id="by" name="by">${STAFF.map((s) => `<option>${s}</option>`).join("")}</select></div><div class="field"><label for="storage">Storage location</label><select id="storage" name="storage">${STORE.map((s) => `<option>${esc(s)}</option>`).join("")}</select></div></div></section>
      <section class="panel"><h2>Record preview</h2><div id="sum"></div><p class="msg-line" id="msg" role="alert"></p><div class="stack"><button type="submit" class="btn btn-dark" data-go="save">Save item</button>${edit ? "" : `<button type="submit" class="btn" data-go="more">Save and add another</button>`}<a class="btn" href="#">Cancel</a></div></section></form>`;
    const f = $("f"), val = () => Object.fromEntries(new FormData(f));
    const where = (d) => (d.where === "Room" ? (d.room ? "Room " + d.room : "") : d.area.trim());
    if (edit) { f.elements.desc.value = edit.desc; f.elements.cat.value = edit.cat; f.elements.date.value = edit.date; f.elements.by.value = edit.by; f.elements.storage.value = edit.storage; if (isRoom) f.elements.room.value = edit.where.replace("Room ", ""); else f.elements.area.value = edit.where; }
    const nowT = new Date(); if (!edit) f.elements.time.value = pad(nowT.getHours()) + ":" + pad(nowT.getMinutes());
    else { const m = /^(\d+):(\d+) (AM|PM)$/.exec(edit.time); if (m) f.elements.time.value = pad((+m[1] % 12) + (m[3] === "PM" ? 12 : 0)) + ":" + m[2]; }
    const sum = () => {
      const d = val(); $("roomF").hidden = d.where !== "Room"; $("areaF").hidden = d.where === "Room"; $("room").required = d.where === "Room"; $("area").required = d.where !== "Room";
      $("ph").innerHTML = thumbBox({ photo });
      $("sum").innerHTML = `<dl><dt>ID</dt><dd>${id}${edit ? "" : " (auto)"}</dd><dt>Item</dt><dd>${esc(d.desc || "-")}</dd><dt>Category</dt><dd>${esc(d.cat)}</dd><dt>Found</dt><dd>${esc(where(d) || "-")}</dd><dt>Date</dt><dd>${esc(d.date ? FD.fmt(d.date) : "-")}</dd><dt>Found by</dt><dd>${esc(d.by)}</dd><dt>Status</dt><dd>${edit ? edit.status : "Registered"}</dd></dl>`;
    };
    f.addEventListener("input", sum); f.addEventListener("change", sum);
    const pick = async (e) => {
      const file = e.target.files[0]; e.target.value = ""; if (!file) return;
      if (!["image/jpeg", "image/png"].includes(file.type)) { $("msg").textContent = "Only JPG or PNG photos are accepted."; return; }
      if (file.size > 5 * 1024 * 1024) { $("msg").textContent = "The photo exceeds the 5 MB limit."; return; }
      $("msg").textContent = ""; photo = await thumb(file); sum();
    };
    $("upB").onclick = () => $("up").click(); $("camB").onclick = () => $("cam").click(); $("up").onchange = $("cam").onchange = pick;
    let more = false; f.addEventListener("click", (e) => { more = e.target.dataset.go === "more"; });
    f.onsubmit = (e) => {
      e.preventDefault(); const d = val(), w = where(d), tm = new Date(`2000-01-01T${d.time}`);
      const rec = { desc: d.desc.trim(), cat: d.cat, where: w, date: d.date, time: clock(tm), by: d.by, storage: d.storage, photo };
      if (edit) Object.assign(edit, rec);
      else { S.n.LF += 1; S.found.push({ id, ...rec, status: "Registered", inq: [] }); }
      put(); toast(edit ? `${id} updated.` : `${id} saved.`); ui.sel = id;
      if (more) { location.hash = "#new"; route(); } else location.hash = "";
    };
    $("view").onclick = $("view").oninput = $("view").onchange = null;
    sum();
  }

  /* ================= HOUSEKEEPING DASHBOARD (same format as the Front Desk Dashboard) ================= */
  function dash() {
    const S = get(), rows = cleanRows(), rs = reservedSet();
    const n = (x) => rows.filter((i) => i.cl === x).length, rush = rows.filter((i) => i.t && i.t.rush).length;
    const openRep = S.repairs.filter((r) => r.status !== "Completed"), openInc = S.incidents.filter((r) => r.status !== "Resolved");
    const reg = S.found.filter((f) => f.status === "Registered").length;
    const stat = (l, v, note) => `<div class="stat">${l}<b>${v}</b>${note}</div>`;
    const act = (h, t, sub) => `<a class="action" href="${h}"><b>${t}</b>${sub}</a>`;
    const rank = { Emergency: 0, High: 1, Normal: 2, Low: 3 };
    const issues = [
      ...openRep.map((r) => ({ id: r.id, loc: "Room " + r.room, what: r.item, u: r.urgency, s: r.status })),
      ...openInc.map((r) => ({ id: r.id, loc: r.loc, what: r.type, u: r.urgency, s: r.status })),
    ].sort((a, b) => rank[a.u] - rank[b.u]).slice(0, 6);
    const todo = rows.filter((i) => i.t).slice(0, 6), none = (c) => `<tr><td colspan="${c}">None today.</td></tr>`;
    const BOARD = { available: "available", reserved: "reserved", occupied: "occupied", cleaning: "pending", "out-of-service": "out" };
    $("view").innerHTML = `<h1>Housekeeping Dashboard</h1>
      <div class="row four">${stat("To clean", n("Pending"), rush + " rush")}${stat("In progress", n("In Progress"), "being cleaned")}${stat("Awaiting inspection", n("Cleaned"), "cleaned")}${stat("Ready for check-in", rows.filter((i) => i.ready === "Ready").length, "of " + rows.length)}</div>
      <div class="row four">${act("housekeeping.html", "Cleaning Status", "Report and track rooms")}${act("repairs.html", "Repair Requests", openRep.length + " open")}${act("incidents.html", "Incident Reports", openInc.length + " open")}${act("lost-found.html", "Lost &amp; Found", reg + " registered")}</div>
      <div class="row two">
      <section class="panel"><h2>Rooms to clean</h2><div class="scroll"><table><thead><tr><th>Room</th><th>Room type</th><th>Cleaning</th><th>Assigned</th><th>Updated</th></tr></thead><tbody>${todo.map((i) => `<tr><td>${i.no}${i.t.rush ? " " + pill("u-Emergency", "Rush") : ""}</td><td>${esc(i.type)}</td><td>${pill(SP[i.cl], i.cl)}</td><td>${esc(i.assigned || "-")}</td><td>${esc(when(i.upd))}</td></tr>`).join("") || none(5)}</tbody></table></div></section>
      <section class="panel"><h2>Open repairs and incidents</h2><div class="scroll"><table><thead><tr><th>ID</th><th>Location</th><th>Issue</th><th>Urgency</th><th>Status</th></tr></thead><tbody>${issues.map((i) => `<tr><td>${i.id}</td><td>${esc(i.loc)}</td><td>${esc(i.what)}</td><td>${pill("u-" + i.u, i.u)}</td><td>${pill(SP[i.s], i.s)}</td></tr>`).join("") || none(5)}</tbody></table></div></section></div>
      <section class="panel"><h2>Room status board</h2><div class="legend"><span><i class="available"></i>Available</span><span><i class="reserved"></i>Reserved</span><span><i class="occupied"></i>Occupied</span><span><i class="pending"></i>Cleaning</span><span><i class="out"></i>Out of Service</span></div><div class="board">${FD.rooms().map((r) => `<span class="${BOARD[stateOf(r, rs)]}">${r.no}</span>`).join("")}</div></section>`;
  }

  /* ---------- router ---------- */
  const LISTS = { housekeeping: cleaning, repairs, incidents, found };
  const FORMS = { housekeeping: cleanForm, repairs: repairForm, incidents: incidentForm, found: foundForm };
  function route() {
    const [v, arg] = location.hash.slice(1).split("/");
    if (page === "hkdash") dash();
    else if (v === "new" || v === "edit") FORMS[page](arg, v); else listView(LISTS[page]);
    side(); window.scrollTo(0, 0);
  }
  if (!FD || !FD.rooms || !FD.setRoomStatus) {
    $("view").innerHTML = `<section class="panel"><h2>Setup needed</h2><p>Add <b>rooms()</b> and <b>setRoomStatus()</b> to frontdesk-data.js (see the patch), then reload.</p></section>`;
    return;
  }
  sync();
  if (page === "housekeeping") { const r = new URLSearchParams(location.search).get("room"); if (r) { ui.q = r; ui.sel = r; } }
  window.addEventListener("hashchange", route);
  route();
})();
