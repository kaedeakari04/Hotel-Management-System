/* hk.js - Housekeeping module (Incident Reports, Lost & Found).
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
    n: { INC: 6, LF: 45 }, draft: {},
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
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.incidents && s.found && s.n) { s.draft = s.draft || {}; return (mem = s); } } catch (e) { /* fall through */ }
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
  const roomInfo = (no) => FD.rooms().find((r) => r.no === Number(no));
  const setOos = (no) => { const r = roomInfo(no); if (!r || r.status === "occupied") return false; FD.setRoomStatus(Number(no), "out-of-service"); return true; };
  const release = (no, exceptId) => { // back to Available only if no other open incident still holds the room
    const r = roomInfo(no);
    const held = get().incidents.some((x) => x.room === no && x.oos && x.status !== "Resolved" && x.id !== exceptId);
    if (r && r.status === "out-of-service" && !held) FD.setRoomStatus(no, "available");
  };

  /* ---------- menu badge (open incidents) ---------- */
  function badge() {
    const a = document.querySelector('.oak-nav a[href="incidents.html"]'); if (!a) return;
    const n = get().incidents.filter((x) => x.status !== "Resolved").length;
    let c = a.querySelector(".count");
    if (!n) { if (c) c.remove(); return; }
    if (!c) { c = document.createElement("span"); c.className = "count"; a.append(c); }
    c.textContent = n;
  }

  /* ---------- generic list page ---------- */
  const ui = { f: "All", q: "", x: "all", pg: 1, sel: null };
  function listView(c) {
    $("view").innerHTML = `<div class="top"><h1>${c.title}</h1><a class="btn btn-dark" href="#new">+ ${c.action}</a></div>
      <div id="sums"></div>
      <section class="panel"><div class="tools"><input id="q" type="search" placeholder="${c.ph}" aria-label="${c.ph}" value="${esc(ui.q)}"><div id="chips"></div>${c.extra ? c.extra() : ""}</div>
      <h2>${c.h2}</h2><div class="scroll"><table><thead><tr>${c.cols.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody id="rows"></tbody></table></div><div id="pager"></div>${c.legend || ""}</section>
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
        paint(); badge();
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
  const legend = (groups) => `<div class="hk-legend">${groups.map(([t, list]) => `<span><b>${t}</b>${list.map(([c, x]) => pill(c, x)).join("")}</span>`).join("")}</div>`;

  function draftBox(kind, f) { // restore a saved draft into the form
    const d = get().draft[kind]; if (!d) return;
    Object.entries(d).forEach(([k, v]) => { if (f.elements[k]) f.elements[k].value = v; });
    toast("Draft restored.");
  }

  /* ================= INCIDENT REPORTS ================= */
  const incidents = {
    title: "Incident Reports", action: "Report incident", ph: "Search room or incident", h2: "Reports",
    legend: legend([["Urgency", URG.map((u) => ["u-" + u, u])], ["Status", [["pending", "Reported"], ["progress", "In Progress"], ["done", "Resolved"]]]]),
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
        <div class="detgrid"><div>${tl(steps, done)}</div><div><p>${esc(i.details)}</p>${i.log && i.log.length ? `<h4>Updates</h4>${hist(i.log)}` : ""}<div class="btnrow"><button type="button" class="btn" data-act="upd">Add update</button><button type="button" class="btn sm ghost" data-act="adv"${i.status === "Resolved" ? " disabled" : ""}>Advance status (demo)</button></div></div></div></section>`;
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
    legend: legend([["Status", [["progress", "Registered"], ["done", "Claimed"], ["muted", "Closed"]]]]),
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


  /* ================= HOUSEKEEPING / ROOM CLEANING ================= */
  function housekeepingView() {
    const rooms = FD.rooms().slice().sort((a, b) => a.no - b.no);
    const cleaning = rooms.filter((r) => r.status === "cleaning").length;
    const ready = rooms.filter((r) => r.status === "available").length;
    const occupied = rooms.filter((r) => r.status === "occupied").length;
    $("view").innerHTML = `<div class="top"><h1>Housekeeping | Room Cleaning</h1></div>
      <div class="sums">
        <div class="sum"><span>Needs cleaning</span><b>${cleaning}</b></div>
        <div class="sum"><span>Ready rooms</span><b>${ready}</b></div>
        <div class="sum"><span>Occupied</span><b>${occupied}</b></div>
      </div>
      <section class="panel"><h2>Room status</h2>
        <div class="scroll"><table><thead><tr><th>Room</th><th>Floor</th><th>Room type</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>${rooms.map((r) => `<tr><td>${r.no}</td><td>${r.floor}</td><td>${esc(r.type)}</td><td>${roomPill(r.status)}</td><td>
          ${r.status === "cleaning" ? `<button type="button" class="btn sm" data-room-ready="${r.no}">Mark ready</button>` :
            r.status === "available" ? `<button type="button" class="btn sm" data-room-clean="${r.no}">Mark cleaning</button>` : "—"}
        </td></tr>`).join("")}</tbody></table></div>
      </section>`;
    $("view").onclick = (e) => {
      const readyBtn = e.target.closest("[data-room-ready]");
      const cleanBtn = e.target.closest("[data-room-clean]");
      if (readyBtn) { FD.setRoomStatus(Number(readyBtn.dataset.roomReady), "available"); toast(`Room ${readyBtn.dataset.roomReady} marked ready.`); housekeepingView(); }
      if (cleanBtn) {
        const no = Number(cleanBtn.dataset.roomClean);
        const room = roomInfo(no);
        if (room && room.status === "available") { FD.setRoomStatus(no, "cleaning"); toast(`Room ${no} marked for cleaning.`); housekeepingView(); }
      }
    };
  }
  function housekeepingDashboard() {
    const rooms = FD.rooms();
    const n = (status) => rooms.filter((r) => r.status === status).length;
    const open = reps().filter((x) => x.status !== "Completed");
    const dirty = rooms.filter((r) => r.status === "cleaning");
    const BOARD = { available: "available", reserved: "reserved", occupied: "occupied", cleaning: "pending", "out-of-service": "out" };
    $("view").innerHTML = `<h1>Housekeeping Dashboard</h1>
      <div class="row four">
        <div class="stat">Needs cleaning<b>${n("cleaning")}</b>of ${rooms.length}</div>
        <div class="stat">Ready rooms<b>${n("available")}</b>of ${rooms.length}</div>
        <div class="stat">Occupied<b>${n("occupied")}</b>${rooms.length ? Math.round(n("occupied") / rooms.length * 100) : 0}%</div>
        <div class="stat">Out of service<b>${n("out-of-service")}</b>${open.length} open repair${open.length === 1 ? "" : "s"}</div>
      </div>
      <div class="row two">
        <a class="action" href="housekeeping.html"><b>Cleaning Status</b>Update room cleaning</a>
        <a class="action" href="repairs.html"><b>Repair Requests</b>Report and track repairs</a>
      </div>
      <div class="row two">
        <section class="panel"><h2>Rooms to clean</h2>
          <table><thead><tr><th>Room</th><th>Floor</th><th>Room type</th><th>Status</th></tr></thead><tbody>
          ${dirty.map((r) => `<tr><td>${r.no}</td><td>${Math.floor(r.no / 100)}</td><td>${esc(r.type)}</td><td>${roomPill(r.status)}</td></tr>`).join("") || `<tr><td colspan="4">No rooms waiting for cleaning.</td></tr>`}
          </tbody></table></section>
        <section class="panel"><h2>Open repair requests</h2>
          <table><thead><tr><th>ID</th><th>Location</th><th>Issue</th><th>Urgency</th><th>Status</th></tr></thead><tbody>
          ${open.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5).map((i) => `<tr><td>${i.id}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${pill("u-" + i.urgency, i.urgency)}</td><td>${pill(SP[i.status], i.status)}</td></tr>`).join("") || `<tr><td colspan="5">No open repair requests.</td></tr>`}
          </tbody></table></section>
      </div>
      <section class="panel"><h2>Room status board</h2>
        <div class="legend"><span><i class="available"></i>Available</span><span><i class="reserved"></i>Reserved</span><span><i class="occupied"></i>Occupied</span><span><i class="pending"></i>Cleaning</span><span><i class="out"></i>Out of Service</span></div>
        <div class="board">${rooms.map((r) => `<span class="${BOARD[r.status] || ""}">${r.no}</span>`).join("")}</div>
      </section>`;
    $("view").onclick = null;
  }

  /* ================= REPAIR REQUESTS ================= */
  const RTYPES = ["Plumbing", "Electrical", "Aircon", "Furniture", "TV / Appliance", "Other"];
  const reps = () => {
    const S = get();
    if (!S.repairs) {
      S.n.REP = 3;
      S.repairs = [
        { id: "REP-03", loc: "Room 203", room: 203, type: "Plumbing", urgency: "High", status: "In Progress", details: "Bathroom sink is leaking", at: ago(5), by: "Ana R.", staff: "Ken", log: [] },
        { id: "REP-02", loc: "Room 104", room: 104, type: "Aircon", urgency: "Normal", status: "Pending", details: "Aircon is not cold", at: ago(20), by: "Ana R.", staff: "", log: [] },
        { id: "REP-01", loc: "Lobby", room: null, type: "Furniture", urgency: "Low", status: "Completed", details: "Loose leg on the waiting sofa", at: ago(50), by: "Ana R.", staff: "Joel", log: [] },
      ];
    }
    return S.repairs;
  };
  const repairs = {
    title: "Repair Requests", action: "New repair request", ph: "Search room or repair", h2: "Requests",
    legend: legend([["Urgency", URG.map((u) => ["u-" + u, u])], ["Status", [["pending", "Pending"], ["progress", "In Progress"], ["done", "Completed"]]]]),
    cols: ["ID", "Location", "Issue", "Urgency", "Status", "Time", "Action"],
    chips: ["All", "Pending", "In Progress", "Completed"], extra: urgSelect,
    items: () => reps().slice().sort((a, b) => b.at.localeCompare(a.at)), key: (i) => i.id,
    cards: () => { const r = reps(), n = (s) => r.filter((x) => x.status === s).length; return [["Pending", n("Pending"), "Pending"], ["In Progress", n("In Progress"), "In Progress"], ["Completed", n("Completed"), "Completed"]]; },
    match: (i, u) => (u.f === "All" || i.status === u.f) && (u.x === "all" || i.urgency === u.x) && has(`${i.id} ${i.loc} ${i.type}`, u.q),
    row: (i) => `<td>${i.id}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${pill("u-" + i.urgency, i.urgency)}</td><td>${pill(SP[i.status], i.status)}</td><td>${esc(when(i.at))}</td><td><button type="button" class="btn sm" data-act="view" data-key="${i.id}">View</button></td>`,
    detail: (k) => {
      const i = reps().find((x) => x.id === k); if (!i) return "";
      const steps = [["Requested", when(i.at)], ["Repair in progress", i.staff ? "Assigned to " + i.staff : ""], ["Completed", ""]];
      const done = i.status === "Completed" ? 3 : i.status === "In Progress" ? 2 : 1;
      return `<section class="panel det"><div class="dethead"><div><h2>${i.id}: ${esc(i.loc)}</h2><p>${esc(i.type)} | Requested by ${esc(i.by)}, ${esc(when(i.at))}</p></div><div>${pill("u-" + i.urgency, i.urgency)}</div></div>
        <div class="detgrid"><div>${tl(steps, done)}</div><div><p>${esc(i.details)}</p>${i.log && i.log.length ? `<h4>Updates</h4>${hist(i.log)}` : ""}<div class="btnrow"><button type="button" class="btn" data-act="upd">Add update</button><button type="button" class="btn sm ghost" data-act="adv"${i.status === "Completed" ? " disabled" : ""}>${i.status === "Pending" ? "Start repair" : "Mark completed"}</button></div></div></div></section>`;
    },
    act: (a, k) => {
      const i = reps().find((x) => x.id === k); if (!i) return;
      i.log = i.log || [];
      if (a === "upd") { const m = prompt("Add an update:"); if (!m || !m.trim()) return; i.log.push([iso(), m.trim()]); }
      if (a === "adv") {
        i.status = i.status === "Pending" ? "In Progress" : "Completed";
        i.log.push([iso(), i.status === "Completed" ? "Repair completed" : "Repair started"]);
      }
      put();
    },
  };
  function repairForm() {
    reps();
    $("view").innerHTML = `<div class="top"><h1>New Repair Request</h1><a class="btn" href="#">Back</a></div>
      <form id="f"><section class="panel"><h2>Repair details</h2>
      <div class="field"><span class="lab">Issue type</span>${radios("type", RTYPES, "Plumbing")}</div>
      <div class="field"><span class="lab">Location</span>${radios("where", ["Room", "Hotel area"], "Room")}</div>
      <div class="grid2"><div class="field" id="roomF"><label for="room">Room</label>${roomSelect("room", "").replace("<select", '<select id="room"')}</div><div class="field" id="areaF" hidden><label for="area">Hotel area</label><input id="area" name="area" maxlength="60" placeholder="e.g. Lobby, pool area"></div>
      <div class="field"><label for="staff">Assign to (optional)</label><select id="staff" name="staff"><option value="">Not assigned</option>${STAFF.map((s) => `<option>${s}</option>`).join("")}</select></div></div>
      <div class="field"><span class="lab">Urgency</span>${radios("urgency", URG, "Normal")}</div>
      <div class="field"><label for="details">Details</label><textarea id="details" name="details" maxlength="400" required placeholder="What needs to be repaired?"></textarea></div>
      <p class="msg-line" id="msg" role="alert"></p>
      <div class="stack"><button type="submit" class="btn btn-dark">Submit request</button><a class="btn" href="#">Cancel</a></div></section></form>`;
    const f = $("f"), val = () => Object.fromEntries(new FormData(f));
    const sync = () => { const d = val(); $("roomF").hidden = d.where !== "Room"; $("areaF").hidden = d.where === "Room"; $("room").required = d.where === "Room"; $("area").required = d.where !== "Room"; };
    f.addEventListener("change", sync); sync();
    f.onsubmit = (e) => {
      e.preventDefault();
      const d = val(), S = get(), room = d.where === "Room" ? +d.room : null;
      const id = "REP-" + pad(++S.n.REP);
      S.repairs.push({ id, loc: room ? "Room " + room : d.area.trim(), room, type: d.type, urgency: d.urgency, status: "Pending", details: d.details.trim(), at: iso(), by: "Ana R.", staff: d.staff || "", log: [] });
      put(); toast(`${id} submitted.`); ui.sel = id; location.hash = "";
    };
  }

  /* ---------- router ---------- */
  const LISTS = { incidents, found, repairs };
  const FORMS = { incidents: incidentForm, found: foundForm, repairs: repairForm };
  function route() {
    const [v, arg] = location.hash.slice(1).split("/");
    if (page === "housekeeping") housekeepingView();
    else if (page === "hkdash") housekeepingDashboard();
    else if (v === "new" || v === "edit") FORMS[page](arg, v);
    else if (LISTS[page]) listView(LISTS[page]);
    else $("view").innerHTML = `<section class="panel"><h2>Page not found</h2><p>This module is not configured.</p></section>`;
    badge(); window.scrollTo(0, 0);
  }
  if (!FD || !FD.rooms || !FD.setRoomStatus) {
    $("view").innerHTML = `<section class="panel"><h2>Setup needed</h2><p>Add <b>rooms()</b> and <b>setRoomStatus()</b> to frontdesk-data.js (see the patch), then reload.</p></section>`;
    return;
  }
  get(); put(); // save the starting data so the menu count is correct from the first visit
  window.addEventListener("hashchange", route);
  route();
})();