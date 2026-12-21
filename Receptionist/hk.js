/* Oakhaven Housekeeping, Repairs, Incident Reports and Lost & Found */
(() => {
  'use strict';
  const FD = window.FrontDesk;
  const $ = id => document.getElementById(id);
  const page = document.body.dataset.page;
  const KEY = 'oakhaven_housekeeping_v1';
  const STAFF = ['Joy', 'Ken', 'Joel', 'Mia'];
  const URG = ['Emergency', 'High', 'Normal', 'Low'];
  const CATS = ['Wallet / bag', 'Phone / electronics', 'Clothing', 'Jewelry', 'Documents / ID', 'Other'];
  const STORE = ['Front desk safe', 'Housekeeping office', 'Lost & found shelf', 'Admin office'];
  const RTYPES = ['Plumbing', 'Electrical', 'Aircon', 'Furniture', 'TV / Appliance', 'Other'];
  const ITYPES = ['Hazard', 'Damage', 'Injury', 'Fire / emergency', 'Guest complaint', 'Other'];
  const MAX_PHOTOS = 5, MAX_MB = 5;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const iso = () => new Date().toISOString();
  const ago = h => new Date(Date.now() - h * 3600000).toISOString();
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const clock = (d = new Date()) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const when = s => { const d = new Date(s); return (d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ') + clock(d); };
  const SP = { Pending: 'pending', 'In Progress': 'progress', Cleaned: 'done', Ready: 'available', Reported: 'pending', Resolved: 'done', Completed: 'done', Registered: 'progress', Claimed: 'done', Closed: 'muted' };
  const pill = (cls, text) => `<span class="pill ${esc(cls || 'muted')}">${esc(text)}</span>`;
  const statusPill = s => pill(({ available: 'available', reserved: 'reserved', occupied: 'occupied', cleaning: 'pending', 'out-of-service': 'out' })[s] || 'muted', ({ available: 'Available', reserved: 'Reserved', occupied: 'Occupied', cleaning: 'Cleaning', 'out-of-service': 'Out of Service' })[s] || s);
  function toast(text) { document.querySelector('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = text; document.body.append(t); setTimeout(() => t.remove(), 4200); }
  const seed = () => ({
    n: { INC: 6, LF: 45, REP: 3 }, draft: {},
    incidents: [
      { id: 'INC-06', loc: 'Lobby', room: null, type: 'Injury', urgency: 'High', status: 'Resolved', details: 'Guest slipped near the entrance', oos: false, at: ago(28), by: 'Ana R.' },
      { id: 'INC-05', loc: 'Room 402', room: 402, type: 'Guest complaint', urgency: 'Normal', status: 'Resolved', details: 'Noise complaint from next room', oos: false, at: ago(27), by: 'Ana R.' },
      { id: 'INC-04', loc: 'Pool area', room: null, type: 'Damage', urgency: 'Low', status: 'Resolved', details: 'Broken tile at the pool edge', oos: false, at: ago(70), by: 'Ana R.' },
      { id: 'INC-03', loc: 'Room 305', room: 305, type: 'Hazard', urgency: 'High', status: 'Resolved', details: 'Smoke smell in the room', oos: false, at: ago(96), by: 'Ana R.' },
      { id: 'INC-02', loc: 'Room 203', room: 203, type: 'Damage', urgency: 'High', status: 'In Progress', details: 'Broken glass near the window', oos: false, at: ago(3), by: 'Ana R.' }
    ],
    found: [
      { id: 'LF-0045', desc: 'Black wallet', cat: 'Wallet / bag', where: 'Room 104', date: FD.addDays(FD.today(), -1), time: '2:15 PM', by: 'Joy', storage: 'Front desk safe', status: 'Registered', photo: null, inq: [] },
      { id: 'LF-0044', desc: 'Phone charger', cat: 'Phone / electronics', where: 'Room 305', date: FD.addDays(FD.today(), -2), time: '10:40 AM', by: 'Ken', storage: 'Housekeeping office', status: 'Claimed', photo: null, inq: [{ name: 'R. Cruz', contact: '0917 000 1111', at: ago(30) }] },
      { id: 'LF-0043', desc: 'Blue umbrella', cat: 'Other', where: 'Lobby', date: FD.addDays(FD.today(), -2), time: '6:05 PM', by: 'Mia', storage: 'Lost & found shelf', status: 'Registered', photo: null, inq: [] },
      { id: 'LF-0042', desc: 'Reading glasses', cat: 'Other', where: 'Room 202', date: FD.addDays(FD.today(), -3), time: '9:20 AM', by: 'Joy', storage: 'Front desk safe', status: 'Registered', photo: null, inq: [] },
      { id: 'LF-0040', desc: 'Passport holder', cat: 'Documents / ID', where: 'Room 104', date: FD.addDays(FD.today(), -5), time: '11:00 AM', by: 'Joel', storage: 'Admin office', status: 'Closed', photo: null, inq: [] }
    ],
    repairs: [
      { id: 'REP-03', loc: 'Room 203', room: 203, type: 'Plumbing', urgency: 'High', status: 'In Progress', details: 'Bathroom sink is leaking', at: ago(5), by: 'Ana R.', staff: 'Ken', log: [] },
      { id: 'REP-02', loc: 'Room 104', room: 104, type: 'Aircon', urgency: 'Normal', status: 'Pending', details: 'Aircon is not cold', at: ago(20), by: 'Ana R.', staff: '', log: [] },
      { id: 'REP-01', loc: 'Lobby', room: null, type: 'Furniture', urgency: 'Low', status: 'Completed', details: 'Loose leg on the waiting sofa', at: ago(50), by: 'Ana R.', staff: 'Joel', log: [] }
    ]
  });
  let mem;
  function get() {
    if (mem) return mem;
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.incidents) && Array.isArray(s.found) && s.n) {
        s.draft ||= {};
        if (!Array.isArray(s.repairs)) s.repairs = seed().repairs;
        s.n.REP ||= Math.max(3, ...s.repairs.map(r => Number(r.id.split('-')[1]) || 0));
        return mem = s;
      }
    } catch (e) { console.warn('Housekeeping storage unavailable', e); }
    return mem = seed();
  }
  function put() { try { localStorage.setItem(KEY, JSON.stringify(get())); return true; } catch (e) { toast('Could not save. Browser storage may be full.'); return false; } }
  function restoreState(snap) { const S = get(); for (const k of Object.keys(S)) delete S[k]; Object.assign(S, JSON.parse(snap)); }
  function commit(fn) { const snap = JSON.stringify(get()); fn(); if (put()) return true; restoreState(snap); return false; }
  const SAVE_FAIL = 'Could not save. Browser storage may be full: remove the photo(s) or free up space, then try again.';
  const rooms = () => FD.rooms();
  const roomInfo = no => rooms().find(r => r.no === Number(no));
  function release(no, id) {
    const r = roomInfo(no);
    const S = get();
    const incidentOpen = S.incidents.some(x => x.id !== id && x.room === no && x.oos && x.status !== 'Resolved');
    const repairOpen = S.repairs.some(x => x.room === no && x.status !== 'Completed' && ['Emergency', 'High'].includes(x.urgency));
    if (r?.status === 'out-of-service' && !incidentOpen && !repairOpen) FD.setRoomStatus(no, 'available');
  }
  function badge() { const a = document.querySelector('.oak-nav a[href="incidents.html"]'); if (!a) return; const n = get().incidents.filter(x => x.status !== 'Resolved').length; let c = a.querySelector('.count'); if (!n) { c?.remove(); return; } if (!c) { c = document.createElement('span'); c.className = 'count'; a.append(c); } c.textContent = n; }
  const opts = (name, arr, cur) => `<div class="opts">${arr.map(x => `<label class="opt"><input type="radio" name="${name}" value="${esc(x)}" ${x === cur ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>`;
  const select = (name, arr, value = '', placeholder = 'Select') => `<select id="${name}" name="${name}">${placeholder ? `<option value="">${esc(placeholder)}</option>` : ''}${arr.map(x => `<option value="${esc(x)}" ${String(x) === String(value) ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
  const roomSelect = (value = '') => `<select id="room" name="room"><option value="">Select room</option>${rooms().map(r => `<option value="${r.no}" ${String(r.no) === String(value) ? 'selected' : ''}>Room ${r.no} (${esc(r.type)})</option>`).join('')}</select>`;
  const field = (label, html) => `<div class="field"><span class="lab">${esc(label)}</span>${html}</div>`;
  const locationFields = (where = 'Room', room = '', area = '') => `${field('Location', opts('where', ['Room', 'Hotel area'], where))}<div class="grid2"><div class="field" id="roomF"><label for="room">Room</label>${roomSelect(room)}</div><div class="field" id="areaF"><label for="area">Hotel area</label><input id="area" name="area" maxlength="60" value="${esc(area)}" placeholder="e.g. Lobby"></div></div>`;
  function bindLocation(f) { const sync = () => { const room = f.elements.where.value === 'Room'; $('roomF').hidden = !room; $('areaF').hidden = room; f.elements.room.required = room; f.elements.area.required = !room; }; f.addEventListener('change', sync); sync(); return sync; }
  const formData = f => Object.fromEntries(new FormData(f));
  /* ================= VALIDATION ================= */
  const V = {
    text: /[\p{L}\p{N}]/u,
    name: /^\p{L}[\p{L}\s.'-]*$/u,
    place: /^[\p{L}\p{N}][\p{L}\p{N}\s.,'&/()-]*$/u,
    clean: s => String(s ?? '').replace(/\s+/g, ' ').trim(),
    digits: s => String(s ?? '').replace(/\D/g, ''),
    phone(s) { return /^09\d{9}$/.test(V.digits(s)); }
  };
  const locationOf = d => d.where === 'Room' ? 'Room ' + d.room : V.clean(d.area);
  function photoError(file) {
    if (!['image/jpeg', 'image/png'].includes(file.type)) return `${file.name || 'That file'} is not a JPG or PNG image.`;
    if (!file.size) return `${file.name || 'That file'} is empty.`;
    if (file.size > MAX_MB * 1024 * 1024) return `${file.name || 'That photo'} is larger than ${MAX_MB} MB.`;
    return null;
  }
  function showErrors(f, errs) {
    f.querySelectorAll('.err').forEach(el => el.remove());
    f.querySelectorAll('[aria-invalid]').forEach(el => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
    if (!f._validationBound) {
      f._validationBound = true;
      const clearError = e => {
        const name = e.target.name;
        if (!name) return;
        f.querySelectorAll('.err').forEach(el => { if (el.id === 'err-' + name) el.remove(); });
        const controls = f.elements.namedItem(name);
        const elements = controls instanceof RadioNodeList ? Array.from(controls) : controls ? [controls] : [];
        elements.forEach(el => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
        const remaining = f.querySelectorAll('.err').length;
        const message = f.querySelector('#msg');
        if (message) message.textContent = remaining ? `Please fix ${remaining} remaining problem${remaining > 1 ? 's' : ''}.` : '';
      };
      f.addEventListener('input', clearError);
      f.addEventListener('change', clearError);
    }
    let firstInvalid = null;
    errs.forEach(([name, message]) => {
      const controls = f.elements.namedItem(name);
      if (!controls) return;
      const elements = controls instanceof RadioNodeList ? Array.from(controls) : [controls];
      const el = elements[0];
      if (!el) return;
      const error = document.createElement('p');
      error.className = 'err'; error.id = 'err-' + name; error.setAttribute('role', 'alert'); error.textContent = message;
      (el.closest('.field') || el.parentElement).append(error);
      elements.forEach(control => { control.setAttribute('aria-invalid', 'true'); control.setAttribute('aria-describedby', error.id); });
      firstInvalid ||= el;
    });
    const formMessage = f.querySelector('#msg');
    if (formMessage) formMessage.textContent = errs.length ? `Please fix ${errs.length} problem${errs.length > 1 ? 's' : ''} before continuing.` : '';
    firstInvalid?.focus();
    return errs.length === 0;
  }
  const chk = {
    oneOf: (d, name, arr, label) => arr.includes(d[name]) ? null : [name, `Choose a valid ${label}.`],
    location(d) {
      if (d.where === 'Room') {
        if (!d.room) return ['room', 'Select a room.'];
        if (!roomInfo(d.room)) return ['room', 'That room does not exist.'];
        return null;
      }
      if (d.where !== 'Hotel area') return ['where', 'Choose Room or Hotel area.'];
      const a = V.clean(d.area);
      if (!a) return ['area', 'Enter the hotel area.'];
      if (a.length < 2) return ['area', 'Hotel area must be at least 2 characters.'];
      if (a.length > 60) return ['area', 'Hotel area must be 60 characters or fewer.'];
      if (!V.place.test(a)) return ['area', 'Use letters and numbers only (e.g. Lobby).'];
      return null;
    },
    details(d, min = 10) {
      const t = V.clean(d.details);
      if (!t) return ['details', 'Details are required.'];
      if (t.length < min) return ['details', `Add more detail (at least ${min} characters).`];
      if (t.length > 400) return ['details', 'Details must be 400 characters or fewer.'];
      if (!V.text.test(t)) return ['details', 'Details must include words, not only symbols.'];
      return null;
    },
    optionalName(d, name, label) {
      const n = V.clean(d[name]);
      if (!n) return null;
      if (n.length < 2 || n.length > 60 || !V.name.test(n)) return [name, `${label} must be 2-60 letters (spaces, . ' - allowed).`];
      return null;
    }
  };
  const sameLoc = (x, d) => V.clean(x.loc || '').toLowerCase() === locationOf(d).toLowerCase();
  function checkIncident(d, S) {
    const E = [], push = x => x && E.push(x);
    push(chk.oneOf(d, 'type', ITYPES, 'incident type'));
    push(chk.location(d));
    push(chk.optionalName(d, 'guest', 'Guest name'));
    push(chk.oneOf(d, 'urgency', URG, 'urgency'));
    push(chk.details(d));
    if (d.type === 'Fire / emergency' && !['High', 'Emergency'].includes(d.urgency)) E.push(['urgency', 'Fire / emergency reports must be High or Emergency urgency.']);
    if (d.type === 'Injury' && d.urgency === 'Low') E.push(['urgency', 'Injury reports cannot be Low urgency.']);
    if (!E.length && d.type !== 'Fire / emergency') {
      const dup = S.incidents.find(x => x.status !== 'Resolved' && x.type === d.type && sameLoc(x, d));
      if (dup) E.push(['type', `An open ${d.type} report already exists for ${dup.loc} (${dup.id}). Add an update to it instead.`]);
    }
    return E;
  }
  function checkRepair(d, S) {
    const E = [], push = x => x && E.push(x);
    push(chk.oneOf(d, 'type', RTYPES, 'issue type'));
    push(chk.location(d));
    push(chk.oneOf(d, 'urgency', URG, 'urgency'));
    if (d.staff && !STAFF.includes(d.staff)) E.push(['staff', 'Choose a staff member from the list.']);
    push(chk.details(d));
    if (!E.length) {
      const dup = S.repairs.find(x => x.status !== 'Completed' && x.type === d.type && sameLoc(x, d));
      if (dup) E.push(['type', `An open ${d.type} repair already exists for ${dup.loc} (${dup.id}).`]);
    }
    return E;
  }
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    const date = new Date(value + 'T00:00:00');
    if (Number.isNaN(date.getTime())) return false;
    const y = date.getFullYear(), m = pad(date.getMonth() + 1), day = pad(date.getDate());
    return `${y}-${m}-${day}` === value;
  }
  function checkFound(d, S, id) {
    const E = [], desc = V.clean(d.desc), now = pad(new Date().getHours()) + ':' + pad(new Date().getMinutes());
    if (!desc) E.push(['desc', 'Item description is required.']);
    else if (desc.length < 3) E.push(['desc', 'Description must be at least 3 characters.']);
    else if (desc.length > 80) E.push(['desc', 'Description must be 80 characters or fewer.']);
    else if (!V.text.test(desc)) E.push(['desc', 'Description must include letters or numbers.']);
    if (!CATS.includes(d.cat)) E.push(['cat', 'Choose a category.']);
    const loc = chk.location(d); if (loc) E.push(loc);
    if (!validDate(d.date)) E.push(['date', 'Enter a valid date found.']);
    else if (d.date > FD.today()) E.push(['date', 'Date found cannot be in the future.']);
    else if (d.date < FD.addDays(FD.today(), -365)) E.push(['date', 'Date found cannot be more than 1 year ago.']);
    if (!d.time) E.push(['time', 'Time found is required.']);
    else if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) E.push(['time', 'Enter a valid time in HH:MM format.']);
    else if (d.date === FD.today() && d.time > now) E.push(['time', 'Time found cannot be in the future.']);
    if (!STAFF.includes(d.by)) E.push(['by', 'Choose who found the item.']);
    if (!STORE.includes(d.storage)) E.push(['storage', 'Choose a storage location.']);
    if (desc && !loc && validDate(d.date)) {
      const normalize = value => V.clean(value).toLowerCase();
      const duplicate = S.found.find(x => x.id !== id && x.status !== 'Closed' && normalize(x.desc) === normalize(desc) && normalize(x.where) === normalize(locationOf(d)) && x.date === d.date);
      if (duplicate) E.push(['desc', `Possible duplicate: ${duplicate.id}. An active record already exists for this item, location, and date.`]);
    }
    return E;
  }
  function header(title, action = '', href = '#new') { return `<div class="top"><h1>${esc(title)}</h1>${action ? `<a class="btn btn-dark" href="${href}">+ ${esc(action)}</a>` : ''}</div>`; }
  function stats(rows, clickable = false) { return `<div class="sums">${rows.map(([label, n]) => `<${clickable ? 'button type="button"' : 'div'} class="sum" ${clickable ? `data-filter="${esc(label)}"` : ''}><span>${esc(label)}</span><b>${n}</b>${clickable ? '<em>View ›</em>' : ''}</${clickable ? 'button' : 'div'}>`).join('')}</div>`; }
  const table = (heads, rows, empty = 'No records.') => `<div class="scroll"><table><thead><tr>${heads.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${heads.length}">${esc(empty)}</td></tr>`}</tbody></table></div>`;
  const urgency = i => pill('u-' + i.urgency, i.urgency);
  const recordStatus = i => pill(SP[i.status] || 'muted', i.status);
  const thumbBox = (i, sm = false) => `<div class="photo${sm ? ' sm' : ''}" ${i.photo ? `style="background-image:url('${i.photo}')"` : ''}>${i.photo ? '' : 'No photo'}</div>`;
  const ui = { filter: 'All', query: '', category: 'all', page: 1, selected: null };
  const CONFIG = {
    incidents: { title: 'Incident Reports', action: 'Report incident', heads: ['ID', 'Location', 'Type', 'Urgency', 'Status', 'Time', 'Room status', 'Action'], statuses: ['All', 'Reported', 'In Progress', 'Resolved', 'Out of service'], list: () => get().incidents, search: i => `${i.id} ${i.loc} ${i.type}`, row: i => `<td>${esc(i.id)}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${urgency(i)}</td><td>${recordStatus(i)}</td><td>${esc(when(i.at))}</td><td>${i.room ? statusPill(roomInfo(i.room)?.status || 'available') : '-'}</td>`, filter: (i, f) => f === 'Out of service' ? i.oos && i.status !== 'Resolved' : i.status === f },
    found: { title: 'Lost & Found', action: 'Register found item', heads: ['Photo', 'ID', 'Description', 'Found where', 'Date', 'Status', 'Action'], statuses: ['All', 'Registered', 'Claimed', 'Closed'], list: () => get().found, search: i => `${i.id} ${i.desc} ${i.where} ${i.date}`, row: i => `<td>${thumbBox(i, true)}</td><td>${esc(i.id)}</td><td>${esc(i.desc)}</td><td>${esc(i.where)}</td><td>${esc(FD.fmt(i.date))}</td><td>${recordStatus(i)}</td>`, filter: (i, f) => i.status === f },
    repairs: { title: 'Repair Requests', action: 'New repair request', heads: ['ID', 'Location', 'Issue', 'Urgency', 'Status', 'Time', 'Action'], statuses: ['All', 'Pending', 'In Progress', 'Completed'], list: () => get().repairs, search: i => `${i.id} ${i.loc} ${i.type}`, row: i => `<td>${esc(i.id)}</td><td>${esc(i.loc)}</td><td>${esc(i.type)}</td><td>${urgency(i)}</td><td>${recordStatus(i)}</td><td>${esc(when(i.at))}</td>`, filter: (i, f) => i.status === f }
  };
  function listView(kind) {
    const c = CONFIG[kind];
    $('view').innerHTML = header(c.title, c.action) + `<div id="summary"></div><section class="panel"><div class="tools"><input id="q" type="search" maxlength="60" placeholder="Search ${esc(c.title)}" aria-label="Search" value="${esc(ui.query)}"><div id="chips"></div><select id="x"><option value="all">${kind === 'found' ? 'Category' : 'Urgency'}: All</option>${(kind === 'found' ? CATS : URG).map(x => `<option ${x === ui.category ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div><h2>${kind === 'found' ? 'Found items' : kind === 'incidents' ? 'Reports' : 'Requests'}</h2><div id="records"></div><div id="pager"></div></section><div id="detail"></div>`;
    const paint = () => {
      const all = c.list().slice().sort((a, b) => String(b.at || b.id).localeCompare(String(a.at || a.id)));
      $('summary').innerHTML = stats(c.statuses.filter(x => x !== 'All').map(x => [x, all.filter(i => c.filter(i, x)).length]).concat(kind === 'incidents' ? [] : [['All', all.length]]), true);
      $('chips').innerHTML = c.statuses.map(x => `<button type="button" class="chip ${ui.filter === x ? 'on' : ''}" data-filter="${esc(x)}">${esc(x)}</button>`).join('');
      const filtered = all.filter(i => (ui.filter === 'All' || c.filter(i, ui.filter)) && (ui.category === 'all' || (kind === 'found' ? i.cat : i.urgency) === ui.category) && c.search(i).toLowerCase().includes(ui.query.toLowerCase()));
      const pages = Math.max(1, Math.ceil(filtered.length / 8)); ui.page = Math.min(ui.page, pages);
      const subset = filtered.slice((ui.page - 1) * 8, ui.page * 8);
      $('records').innerHTML = table(c.heads, subset.map(i => `<tr data-key="${esc(i.id)}">${c.row(i)}<td><button type="button" class="btn sm" data-view="${esc(i.id)}">View</button></td></tr>`), 'Nothing matches.');
      $('pager').innerHTML = `<div class="pager"><span>Showing ${filtered.length ? (ui.page - 1) * 8 + 1 : 0}-${Math.min(filtered.length, ui.page * 8)} of ${filtered.length}</span><span>${Array.from({ length: pages }, (_, n) => `<button type="button" data-pg="${n + 1}" class="${n + 1 === ui.page ? 'on' : ''}">${n + 1}</button>`).join('')}</span></div>`;
      $('detail').innerHTML = ui.selected ? detailView(kind, ui.selected) : '';
    };
    $('view').onclick = e => {
      const filter = e.target.closest('[data-filter]'); if (filter) { ui.filter = filter.dataset.filter; ui.page = 1; paint(); return; }
      const pg = e.target.closest('[data-pg]'); if (pg) { ui.page = +pg.dataset.pg; paint(); return; }
      const view = e.target.closest('[data-view],tr[data-key]'); if (view) { ui.selected = view.dataset.view || view.dataset.key; paint(); $('detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
      const action = e.target.closest('[data-act]'); if (action) { if (act(kind, action.dataset.act, ui.selected) !== false) { paint(); badge(); } }
    };
    $('view').oninput = e => { if (e.target.id === 'q') { ui.query = e.target.value; ui.page = 1; paint(); } if (e.target.id === 'gc') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11); };
    $('view').onchange = e => { if (e.target.id === 'x') { ui.category = e.target.value; ui.page = 1; paint(); } };
    paint();
  }
  function detailView(kind, id) {
    const i = CONFIG[kind].list().find(x => x.id === id); if (!i) return '';
    const log = (i.log || []).slice().reverse().map(([t, s]) => `<li>${esc(when(t))}: ${esc(s)}</li>`).join('');
    const images = (i.images || []).length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">${i.images.map(src => `<div class="photo sm" style="background-image:url('${src}')"></div>`).join('')}</div>` : '';
    if (kind === 'found') return `<section class="panel det"><div class="dethead"><div><h2>${esc(i.id)}: ${esc(i.desc)}</h2><p>${esc(i.cat)} | Stored: ${esc(i.storage)}</p></div>${recordStatus(i)}</div><div class="detgrid"><div style="display:flex;gap:18px;flex-wrap:wrap">${thumbBox(i)}<dl><dt>Found</dt><dd>${esc(i.where)}</dd><dt>Date found</dt><dd>${esc(FD.fmt(i.date))}, ${esc(i.time)}</dd><dt>Found by</dt><dd>${esc(i.by)}</dd><dt>Status</dt><dd>${esc(i.status)}</dd></dl></div><div><h4>Guest inquiries</h4>${(i.inq || []).map(q => `<p>${esc(q.name)} | ${esc(q.contact)} | ${esc(when(q.at))}</p>`).join('') || '<p>No inquiries.</p>'}<div class="field"><label for="gn">Guest name</label><input id="gn" maxlength="60"></div><div class="field"><label for="gc">Contact number</label><input id="gc" inputmode="numeric" autocomplete="tel" placeholder="09XXXXXXXXX"></div><p class="msg-line" id="gm" role="alert"></p><div class="btnrow"><button type="button" class="btn btn-dark" data-act="inq">Log guest inquiry</button><a class="btn" href="#edit/${encodeURIComponent(i.id)}">Edit details</a><button type="button" class="btn" data-act="tag">Print tag</button>${i.status === 'Registered' && (i.inq || []).length ? '<button type="button" class="btn" data-act="claim">Mark claimed</button>' : ''}${i.status === 'Claimed' ? '<button type="button" class="btn" data-act="close">Close record</button>' : ''}</div></div></div></section>`;
    return `<section class="panel det"><div class="dethead"><div><h2>${esc(i.id)}: ${esc(i.loc)}</h2><p>${esc(i.type)} | ${esc(when(i.at))}</p></div><div>${urgency(i)} ${recordStatus(i)}</div></div><p>${esc(i.details)}</p>${images}${log ? `<h4>Updates</h4><ul class="hist">${log}</ul>` : ''}<div class="btnrow"><button type="button" class="btn" data-act="upd">Add update</button>${i.status !== (kind === 'repairs' ? 'Completed' : 'Resolved') ? `<button type="button" class="btn" data-act="adv">${kind === 'repairs' ? (i.status === 'Pending' ? 'Start repair' : 'Mark completed') : 'Advance status'}</button>` : ''}</div></section>`;
  }
  function act(kind, action, id) {
    const i = CONFIG[kind].list().find(x => x.id === id); if (!i) return false;
    if (action === 'tag') { printTag(i); return false; }
    const snap = JSON.stringify(get()); let rel = null;
    const terminal = kind === 'repairs' ? 'Completed' : kind === 'incidents' ? 'Resolved' : null;
    if ((action === 'upd' || action === 'adv') && i.status === terminal) { toast(`${i.id} is already ${i.status.toLowerCase()}.`); return false; }
    if (action === 'inq') {
      const gn = $('gn'), gc = $('gc'), gm = $('gm'), name = V.clean(gn.value), contact = V.digits(gc.value);
      [gn, gc].forEach(x => x.removeAttribute('aria-invalid'));
      const bad = (el, msg) => { el.setAttribute('aria-invalid', 'true'); gm.textContent = msg; el.focus(); return false; };
      if (i.status !== 'Registered') return bad(gn, 'Inquiries can only be logged while the item is awaiting claim.');
      if (!name) return bad(gn, 'Enter the guest name.');
      if (name.length < 2 || name.length > 60 || !V.name.test(name)) return bad(gn, "Guest name must be 2-60 letters (spaces, . ' - allowed).");
      if (!contact) return bad(gc, 'Enter a contact number.');
      if (!V.phone(contact)) return bad(gc, 'Contact number must be exactly 11 digits and start with 09 (e.g. 09171234567).');
      if ((i.inq || []).some(q => q.name.toLowerCase() === name.toLowerCase() && V.digits(q.contact) === contact)) return bad(gn, 'This guest inquiry is already logged.');
      gm.textContent = ''; (i.inq ||= []).push({ name, contact, at: iso() });
    }
    if (action === 'claim') {
      if (i.status !== 'Registered' || !(i.inq || []).length) { toast('Log a guest inquiry before marking this item as claimed.'); return false; }
      if (!confirm(`Confirm the claimant's identity was verified for ${i.id}?`)) return false;
      i.status = 'Claimed';
    }
    if (action === 'close') { if (i.status !== 'Claimed') { toast('Only claimed items can be closed.'); return false; } i.status = 'Closed'; }
    if (action === 'upd') {
      const response = prompt('Add an update:'); if (response === null) return false;
      const m = V.clean(response); if (!m) return false;
      if (m.length < 3 || m.length > 200 || !V.text.test(m)) { toast('An update must be 3-200 characters and include words.'); return false; }
      (i.log ||= []).push([iso(), m]);
    }
    if (action === 'adv') {
      i.status = kind === 'repairs' ? (i.status === 'Pending' ? 'In Progress' : 'Completed') : (i.status === 'Reported' ? 'In Progress' : 'Resolved');
      (i.log ||= []).push([iso(), i.status]);
      if (kind === 'incidents' && i.status === 'Resolved' && i.oos) rel = [i.room, i.id];
    }
    if (!put()) { restoreState(snap); return false; }
    if (rel) release(...rel);
    if (action === 'inq') toast('Guest inquiry logged.');
    return true;
  }
  function printTag(i) {
    const frame = document.createElement('iframe');
    frame.setAttribute('title', 'Lost and Found print tag');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(frame);
    const w = frame.contentWindow;
    const logo = new URL('logo.png', window.location.href).href;
    const printed = new Date().toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
    const rows = [
      ['Reference No.', i.id], ['Item Description', i.desc], ['Category', i.cat],
      ['Found Location', i.where], ['Date Found', FD.fmt(i.date)], ['Time Found', i.time],
      ['Found By', i.by], ['Storage Location', i.storage], ['Record Status', i.status],
      ['Guest Inquiries', String((i.inq || []).length)]
    ];
    w.document.open();
    w.document.write(`<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>Oakhaven | ${esc(i.id)}</title><style>
      @page { size: A4 portrait; margin: 13mm; }
      * { box-sizing: border-box; }
      body { margin: 0; background: #fff; color: #301c12; font: 12px Arial, sans-serif; }
      .sheet { max-width: 740px; margin: 12px auto; padding: 26px 30px; border: 1px solid #c9b7a6; background: #fff; }
      .top { display: flex; justify-content: space-between; align-items: center; gap: 18px; border-bottom: 2px solid #4b3020; padding-bottom: 18px; }
      .identity { display: flex; align-items: center; gap: 15px; min-width: 0; }
      .logo { width: 82px; height: 82px; object-fit: contain; flex: none; }
      .hotel { font: bold 22px Georgia, serif; margin: 0 0 5px; }
      .tagline { font: italic 12px Georgia, serif; color: #815d49; }
      .document-title { text-align: right; }
      .document-title h1 { font: bold 21px Georgia, serif; letter-spacing: .06em; margin: 0 0 8px; }
      .document-title strong { font-size: 15px; }
      .document-title p { margin: 6px 0 0; color: #755b4c; }
      .section { margin-top: 18px; }
      .section h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .12em; color: #9a6c53; margin: 0 0 10px; }
      .info { border: 1px solid #c9b7a6; border-radius: 6px; background: #f9f5f0; padding: 14px 18px; }
      .row { display: flex; justify-content: space-between; gap: 24px; padding: 9px 0; border-bottom: 1px solid #e4d9ce; }
      .row:last-child { border-bottom: 0; }
      .row span { color: #89614c; }
      .row b { max-width: 60%; text-align: right; overflow-wrap: anywhere; }
      .status { color: #24580e; }
      .footer { margin-top: 22px; border-top: 1px solid #c9b7a6; padding-top: 14px; font-size: 11px; color: #765d4b; line-height: 1.6; }
      .signatures { display: flex; gap: 35px; margin-top: 55px; }
      .signatures div { flex: 1; border-top: 1px solid #4b3020; padding-top: 7px; text-align: center; }
      @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } .sheet { margin: 0 auto; border: 0; padding: 12px; } }
    </style></head><body><main class="sheet"><header class="top"><div class="identity"><img class="logo" src="${esc(logo)}" alt="Oakhaven logo"><div><div class="hotel">Oakhaven Hotel &amp; Suites</div><div class="tagline">Where timeless comfort takes root</div></div></div><div class="document-title"><h1>LOST &amp; FOUND TAG</h1><strong>${esc(i.id)}</strong><p>Printed: ${esc(printed)}</p></div></header><section class="section"><h2>Item Information</h2><div class="info">${rows.map(([label, value]) => `<div class="row"><span>${esc(label)}</span><b class="${label === 'Record Status' ? 'status' : ''}">${esc(value)}</b></div>`).join('')}</div></section><div class="footer">This tag identifies a Lost &amp; Found item registered with Oakhaven Hotel &amp; Suites. Verify the reference number and claimant identity before releasing the item.</div><div class="signatures"><div>Received / Recorded by</div><div>Released / Verified by</div></div></main></body></html>`);
    w.document.close();
    let cleaned = false;
    const cleanup = () => { if (!cleaned) { cleaned = true; frame.remove(); } };
    const print = () => { w.addEventListener('afterprint', cleanup, { once: true }); w.focus(); w.print(); setTimeout(cleanup, 60000); };
    const image = w.document.querySelector('.logo');
    const ready = image && !image.complete ? new Promise(resolve => { image.onload = resolve; image.onerror = resolve; }) : Promise.resolve();
    ready.then(() => setTimeout(print, 150));
  }
  /* Live camera requires HTTPS or localhost. Fallback opens device camera input. */
  async function openCamera(onCapture, fallback) {
    let stream, dialog;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Live camera needs HTTPS or localhost.');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      dialog = document.createElement('dialog');
      dialog.style.cssText = 'border:none;border-radius:12px;padding:20px;width:min(90vw,550px);background:#fff';
      dialog.innerHTML = `<h2>Take Photo</h2><video id="cameraPreview" autoplay playsinline muted style="width:100%;border-radius:8px;background:#000"></video><div class="btnrow"><button type="button" class="btn btn-dark" id="capturePhoto">Capture Photo</button><button type="button" class="btn" id="closeCamera">Cancel</button></div>`;
      document.body.appendChild(dialog);
      const video = dialog.querySelector('#cameraPreview'); video.srcObject = stream;
      const close = () => { stream?.getTracks().forEach(t => t.stop()); if (dialog.open) dialog.close(); dialog.remove(); };
      dialog.querySelector('#closeCamera').onclick = close;
      dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
      dialog.querySelector('#capturePhoto').onclick = async () => {
        if (!video.videoWidth || !video.videoHeight) { toast('Camera is still loading.'); return; }
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        const photo = canvas.toDataURL('image/jpeg', 0.7);
        close(); await onCapture(photo);
      };
      dialog.showModal(); await video.play();
    } catch (error) {
      stream?.getTracks().forEach(t => t.stop());
      dialog?.remove();
      if (typeof fallback === 'function') { toast('Live camera unavailable. Opening your device camera instead.'); fallback(); }
      else toast('Unable to open camera: ' + error.message);
    }
  }
  function imageThumb(file) { return new Promise(resolve => { const img = new Image(), url = URL.createObjectURL(file); img.onload = () => { const scale = Math.min(1, 240 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.7)); }; img.onerror = () => { URL.revokeObjectURL(url); resolve(null); }; img.src = url; }); }
  function foundForm(arg, mode) {
    const S = get(), edit = mode === 'edit' ? S.found.find(i => i.id === decodeURIComponent(arg || '')) : null;
    if (mode === 'edit' && (!edit || edit.status === 'Closed')) {
      $('view').innerHTML = header('Edit Found Item') + `<section class="panel"><h2>${edit ? 'Record is closed' : 'Record not found'}</h2><p>${edit ? esc(edit.id) + ' is closed and can no longer be edited.' : 'That item no longer exists.'}</p><a class="btn" href="#">Back to list</a></section>`;
      return;
    }
    const id = edit?.id || 'LF-' + pad(S.n.LF + 1, 4); let photo = edit?.photo || null;
    const roomMatch = /^Room (\d+)$/.exec(edit?.where || ''); const where = edit ? (roomMatch ? 'Room' : 'Hotel area') : 'Room';
    $('view').innerHTML = header(edit ? 'Edit Found Item' : 'Register Found Item') + `<form id="f" class="two-col"><section class="panel"><h2>Item details</h2>${field('Photo', `<div id="ph"></div><div class="btnrow"><button type="button" class="btn" id="upB">Upload photo</button><button type="button" class="btn" id="camB">Take photo</button></div><input id="up" type="file" accept="image/jpeg,image/png" hidden><input id="cam" type="file" accept="image/*" capture="environment" hidden>`)}<div class="field"><label for="desc">Item description</label><input id="desc" name="desc" maxlength="80" required value="${esc(edit?.desc || '')}"></div>${field('Category', opts('cat', CATS, edit?.cat || CATS[0]))}${locationFields(where, roomMatch?.[1] || '', where === 'Hotel area' ? edit.where : '')}<div class="grid2"><div class="field"><label for="date">Date found</label><input id="date" name="date" type="date" max="${FD.today()}" value="${edit?.date || FD.today()}" required></div><div class="field"><label for="time">Time found</label><input id="time" name="time" type="time" required></div></div><div class="grid2"><div class="field"><label for="by">Found by</label>${select('by', STAFF, edit?.by || STAFF[0], '')}</div><div class="field"><label for="storage">Storage location</label>${select('storage', STORE, edit?.storage || STORE[0], '')}</div></div></section><section class="panel"><h2>Record preview</h2><div id="sum"></div><p id="msg" class="msg-line" role="alert"></p><div class="stack"><button type="submit" class="btn btn-dark" data-go="save">Save item</button>${edit ? '' : '<button type="submit" class="btn" data-go="more">Save and add another</button>'}<a class="btn" href="#">Cancel</a></div></section></form>`;
    const f = $('f');
    if (edit) { const m = /^(\d+):(\d+) (AM|PM)$/.exec(edit.time); if (m) f.elements.time.value = pad((+m[1] % 12) + (m[3] === 'PM' ? 12 : 0)) + ':' + m[2]; }
    else f.elements.time.value = pad(new Date().getHours()) + ':' + pad(new Date().getMinutes());
    const syncLoc = bindLocation(f);
    const paint = () => { const d = formData(f); $('ph').innerHTML = thumbBox({ photo }); $('sum').innerHTML = `<dl><dt>ID</dt><dd>${esc(id)}</dd><dt>Item</dt><dd>${esc(d.desc || '-')}</dd><dt>Category</dt><dd>${esc(d.cat)}</dd><dt>Found</dt><dd>${esc(d.where === 'Room' ? 'Room ' + (d.room || '-') : d.area || '-')}</dd><dt>Date</dt><dd>${esc(d.date || '-')}</dd><dt>Status</dt><dd>${esc(edit?.status || 'Registered')}</dd></dl>`; };
    f.addEventListener('input', paint); f.addEventListener('change', paint);
    $('upB').onclick = () => $('up').click();
    $('camB').onclick = () => openCamera(p => { photo = p; paint(); $('msg').textContent = 'Photo captured successfully.'; }, () => $('cam').click());
    const pick = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; const pe = photoError(file); if (pe) { $('msg').textContent = pe; return; } const t = await imageThumb(file); if (!t) { $('msg').textContent = 'Could not read that photo. Try another one.'; return; } photo = t; $('msg').textContent = ''; paint(); };
    $('up').onchange = $('cam').onchange = pick;
    let more = false;
    f.addEventListener('click', e => { if (e.target.dataset.go) more = e.target.dataset.go === 'more'; });
    f.noValidate = true;
    f.onsubmit = e => {
      e.preventDefault(); const d = formData(f);
      if (!showErrors(f, checkFound(d, S, id))) return;
      const tm = new Date('2000-01-01T' + d.time);
      const rec = { desc: V.clean(d.desc), cat: d.cat, where: locationOf(d), date: d.date, time: clock(tm), by: d.by, storage: d.storage, photo };
      if (!commit(() => { if (edit) Object.assign(S.found.find(x => x.id === id), rec); else { S.n.LF++; S.found.push({ id, ...rec, status: 'Registered', inq: [] }); } })) { $('msg').textContent = SAVE_FAIL; return; }
      toast(`${id} ${edit ? 'updated' : 'saved'}.`); ui.selected = id;
      if (more) { location.hash = '#'; location.hash = '#new'; route(); } else { location.hash = ''; route(); }
    };
    $('view').onclick = $('view').oninput = $('view').onchange = null; syncLoc(); paint();
  }
  function incidentForm() {
    const S = get(), images = [];
    $('view').innerHTML = header('Report Incident') + `<form id="f" class="two-col"><section class="panel"><h2>Incident details</h2>${field('Type', opts('type', ITYPES, 'Hazard'))}${locationFields()}<div class="field"><label for="guest">Guest (optional)</label><input id="guest" name="guest" maxlength="60"></div>${field('Urgency', opts('urgency', URG, 'Normal'))}<div class="field"><label for="details">Details</label><textarea id="details" name="details" maxlength="400" required placeholder="What happened?"></textarea></div>${field('Photos (optional)', `<div class="btnrow"><button type="button" class="btn" id="upB">Upload photo</button><button type="button" class="btn" id="camB">Take photo</button><span id="pc">0 added</span></div><input id="up" type="file" accept="image/jpeg,image/png" multiple hidden><input id="cam" type="file" accept="image/*" capture="environment" hidden>`)}</section><section class="panel"><h2>Report summary</h2><div id="sum"></div><p id="msg" class="msg-line" role="alert"></p><div class="stack"><button class="btn btn-dark" type="submit" id="sub">Submit report</button><button class="btn" type="button" id="draft">Save draft</button><a class="btn" href="#">Cancel</a></div></section></form><dialog id="dlg"><h2>Submit this incident?</h2><p id="dp"></p><div class="btnrow"><button type="button" class="btn" id="no">No, go back</button><button type="button" class="btn btn-dark" id="yes">Yes, submit report</button></div></dialog>`;
    const f = $('f');
    if (S.draft.incident) { for (const [k, v] of Object.entries(S.draft.incident)) { const el = f.elements.namedItem(k); if (el) el.value = v; } toast('Draft restored.'); }
    const impact = d => {
      if (d.where !== 'Room' || !d.room || !['High', 'Emergency'].includes(d.urgency)) return null;
      const r = roomInfo(d.room); if (!r) return null;
      if (r.status === 'occupied') return { oos: false, warn: `Room ${r.no} is occupied, so it cannot be set Out of Service. Transfer the guest first.` };
      if (r.status === 'out-of-service') return { oos: false, warn: `Room ${r.no} is already Out of Service.` };
      if (r.status === 'reserved') return { oos: true, warn: `Room ${r.no} is reserved. Setting it Out of Service may affect an incoming guest.` };
      return { oos: true, warn: `Room ${r.no} will be set Out of Service.` };
    };
    const sync = bindLocation(f);
    const summary = () => { const d = formData(f), im = impact(d), oos = !!im?.oos; $('sub').textContent = oos ? 'Submit and set Out of Service' : 'Submit report'; $('sum').innerHTML = `<dl><dt>Location</dt><dd>${esc(locationOf(d))}</dd><dt>Type</dt><dd>${esc(d.type)}</dd><dt>Urgency</dt><dd>${esc(d.urgency)}</dd><dt>Reported by</dt><dd>Ana R.</dd><dt>Photos</dt><dd>${images.length} added</dd></dl>${im ? `<div class="oosbar">${esc(im.warn)}</div>` : ''}`; };
    f.addEventListener('input', summary); f.addEventListener('change', summary);
    const countPhotos = () => { $('pc').textContent = images.length + ' added'; summary(); };
    $('upB').onclick = () => $('up').click();
    $('camB').onclick = () => openCamera(p => { if (images.length >= MAX_PHOTOS) { $('msg').textContent = `You can add up to ${MAX_PHOTOS} photos.`; return; } images.push(p); countPhotos(); $('msg').textContent = 'Photo captured successfully.'; }, () => $('cam').click());
    $('up').onchange = $('cam').onchange = async e => {
      const files = [...e.target.files]; e.target.value = ''; const problems = [];
      for (const file of files) {
        if (images.length >= MAX_PHOTOS) { problems.push(`You can add up to ${MAX_PHOTOS} photos.`); break; }
        const pe = photoError(file); if (pe) { problems.push(pe); continue; }
        const t = await imageThumb(file); if (t) images.push(t); else problems.push(`Could not read ${file.name}.`);
      }
      countPhotos(); $('msg').textContent = problems.join(' ');
    };
    $('draft').onclick = () => { const d = formData(f); if (!V.clean(d.details) && !(d.where === 'Room' ? d.room : V.clean(d.area))) { $('msg').textContent = 'Add a location or some details before saving a draft.'; return; } $('msg').textContent = ''; if (commit(() => { S.draft.incident = d; })) toast('Draft saved.'); else $('msg').textContent = SAVE_FAIL; };
    f.noValidate = true;
    f.onsubmit = e => { e.preventDefault(); const d = formData(f); if (!showErrors(f, checkIncident(d, S))) return; $('dp').textContent = `${d.type} | ${locationOf(d)} (${d.urgency})` + (impact(d) ? ' - ' + impact(d).warn : ''); $('dlg').showModal(); };
    $('no').onclick = () => $('dlg').close();
    $('yes').onclick = () => {
      const d = formData(f);
      if (!showErrors(f, checkIncident(d, S))) { $('dlg').close(); return; }
      const no = d.where === 'Room' ? Number(d.room) : null;
      let oos = Boolean(no && ['High', 'Emergency'].includes(d.urgency));
      if (oos) {
        const r = roomInfo(no);
        if (!r || ['occupied', 'out-of-service'].includes(r.status)) {
          oos = false;
          toast(r?.status === 'out-of-service' ? 'Room is already Out of Service.' : 'Occupied room cannot be set Out of Service. Transfer guest first.');
        }
      }
      const id = 'INC-' + pad(S.n.INC + 1);
      const rec = { id, loc: locationOf(d), room: no, type: d.type, urgency: d.urgency, status: 'Reported', details: V.clean(d.details) + (V.clean(d.guest) ? ` (Guest: ${V.clean(d.guest)})` : ''), oos, at: iso(), by: 'Ana R.', photos: images.length, images: [...images], log: [] };
      if (!commit(() => { S.n.INC++; S.incidents.push(rec); delete S.draft.incident; })) { $('dlg').close(); $('msg').textContent = SAVE_FAIL; return; }
      if (oos) FD.setRoomStatus(no, 'out-of-service');
      $('dlg').close(); toast(`${id} reported.`); ui.selected = id; location.hash = ''; route();
    };
    $('view').onclick = $('view').oninput = $('view').onchange = null; sync(); summary();
  }
  function repairForm() {
    const S = get();
    $('view').innerHTML = header('New Repair Request') + `<form id="f"><section class="panel"><h2>Repair details</h2>${field('Issue type', opts('type', RTYPES, 'Plumbing'))}${locationFields()}<div class="field"><label for="staff">Assign to (optional)</label>${select('staff', STAFF, '', 'Not assigned')}</div>${field('Urgency', opts('urgency', URG, 'Normal'))}<div class="field"><label for="details">Details</label><textarea id="details" name="details" maxlength="400" required></textarea></div><p id="msg" class="msg-line"></p><div class="stack"><button class="btn btn-dark" type="submit">Submit request</button><a class="btn" href="#">Cancel</a></div></section></form>`;
    const f = $('f'); bindLocation(f); f.noValidate = true;
    f.onsubmit = e => {
      e.preventDefault(); const d = formData(f);
      if (!showErrors(f, checkRepair(d, S))) return;
      const room = d.where === 'Room' ? Number(d.room) : null, id = 'REP-' + pad(S.n.REP + 1);
      const rec = { id, loc: locationOf(d), room, type: d.type, urgency: d.urgency, status: 'Pending', details: V.clean(d.details), at: iso(), by: 'Ana R.', staff: d.staff || '', log: [] };
      if (!commit(() => { S.n.REP++; S.repairs.push(rec); })) { $('msg').textContent = SAVE_FAIL; return; }
      toast(`${id} submitted.`); ui.selected = id; location.hash = ''; route();
    };
  }

// ==========================================
// PHASE 8 - LOST & FOUND API FRONTEND
// ==========================================

async function lostFoundApiView() {
  const view = $('view');
  const API = window.HMSApi;

  if (!API?.enabled()) {
    view.innerHTML =
      header('Lost & Found') +
      '<section class="panel"><p>Lost & Found API is not enabled.</p></section>';
    return;
  }

  let items = [];
  let hotelRooms = [];
  let busy = false;
  let selectedId = null;
  let filter = 'All';
  let query = '';

  function errorMessage(error) {
    if (error?.status === 401) {
      return 'Session expired. Please sign in again.';
    }

    if (error?.status === 403) {
      return 'You do not have permission.';
    }

    return error?.message || 'Lost & Found request failed.';
  }

  function formatDate(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('en-PH', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  }

  function itemStatus(item) {
    if (item.closed_at != null) return 'Closed';

    if (item.claim_status === 'claimed') {
      return 'Claimed';
    }

    return 'Registered';
  }

  function displayStatus(item) {
    const status = itemStatus(item);

    return pill(
      SP[status] || 'muted',
      status
    );
  }

  function itemLocation(item) {
    return item.location_found ||
      `Room ${item.rooms?.room_number || 'Unknown'}`;
  }

  function itemReference(item) {
    return 'LF-' + String(item.found_item_id).padStart(4, '0');
  }

  async function loadData() {
    const [itemResult, roomResult] = await Promise.all([
      API.request('/lost-found'),
      API.request('/rooms')
    ]);

    if (
      !Array.isArray(itemResult.items) ||
      !Array.isArray(roomResult.rooms)
    ) {
      throw new Error('Invalid Lost & Found API response.');
    }

    items = itemResult.items;
    hotelRooms = roomResult.rooms;
  }

  // ==========================================
  // FOUND ITEMS LIST
  // ==========================================

  function renderList() {
    const registered = items.filter(
      item => itemStatus(item) === 'Registered'
    ).length;

    const claimed = items.filter(
      item => itemStatus(item) === 'Claimed'
    ).length;

    const closed = items.filter(
      item => itemStatus(item) === 'Closed'
    ).length;

    const filtered = items.filter(item => {
      const status = itemStatus(item);

      const matchesStatus =
        filter === 'All' || status === filter;

      const searchText = [
        itemReference(item),
        item.item_name,
        item.description,
        itemLocation(item),
        item.claimant_name
      ].join(' ').toLowerCase();

      return matchesStatus &&
        searchText.includes(query.toLowerCase());
    });

    const rows = filtered.map(item => `
      <tr>
        <td>${esc(itemReference(item))}</td>

        <td>${esc(item.item_name || '-')}</td>

        <td>${esc(itemLocation(item))}</td>

        <td>${esc(formatDate(item.date_found))}</td>

        <td>${displayStatus(item)}</td>

        <td>
          <button
            type="button"
            class="btn sm"
            data-found-view="${esc(item.found_item_id)}">
            View
          </button>
        </td>
      </tr>
    `);

    view.innerHTML =
      header('Lost & Found', 'Register found item') +
      stats([
        ['Registered', registered],
        ['Claimed', claimed],
        ['Closed', closed],
        ['All', items.length]
      ], true) +
      `
      <section class="panel">

        <div class="tools">
          <input
            id="found-search"
            type="search"
            maxlength="60"
            placeholder="Search found items"
            value="${esc(query)}"
          >

          <select id="found-filter">
            ${['All', 'Registered', 'Claimed', 'Closed']
              .map(status => `
                <option
                  value="${esc(status)}"
                  ${filter === status ? 'selected' : ''}>
                  ${esc(status)}
                </option>
              `).join('')}
          </select>
        </div>

        <h2>Found Items</h2>

        ${table(
          [
            'ID',
            'Item',
            'Found Where',
            'Date',
            'Status',
            'Action'
          ],
          rows,
          'No found items recorded.'
        )}

      </section>

      <section id="found-detail"></section>
      `;

    $('found-search').oninput = event => {
      query = event.target.value;
      renderList();

      const search = $('found-search');
      search.focus();
      search.setSelectionRange(query.length, query.length);
    };

    $('found-filter').onchange = event => {
      filter = event.target.value;
      renderList();
    };

    view.querySelectorAll('[data-filter]').forEach(button => {
      button.onclick = () => {
        filter = button.dataset.filter;
        renderList();
      };
    });

    view.querySelectorAll('[data-found-view]').forEach(button => {
      button.onclick = () => {
        selectedId = Number(button.dataset.foundView);
        renderDetail();
      };
    });

    if (selectedId !== null) {
      renderDetail();
    }
  }

  // ==========================================
  // FOUND ITEM DETAILS
  // ==========================================

  function renderDetail() {
    const container = $('found-detail');

    if (!container) return;

    const item = items.find(
      record => Number(record.found_item_id) === selectedId
    );

    if (!item) {
      container.innerHTML = '';
      return;
    }

    const status = itemStatus(item);

    let actions = '';

    if (status === 'Registered') {
      actions = `
        <button
          type="button"
          class="btn btn-dark"
          id="found-claim">
          Verify & Claim Item
        </button>
      `;
    }

    if (status === 'Claimed') {
      actions = `
        <button
          type="button"
          class="btn btn-dark"
          id="found-close-record">
          Close Record
        </button>
      `;
    }

    container.innerHTML = `
      <section class="panel det">

        <div class="dethead">
          <div>
            <h2>
              ${esc(itemReference(item))}:
              ${esc(item.item_name)}
            </h2>

            <p>
              ${esc(itemLocation(item))}
              |
              ${esc(formatDate(item.date_found))}
            </p>
          </div>

          <div>${displayStatus(item)}</div>
        </div>

        <p>${esc(item.description || '-')}</p>

        <dl>
          <dt>Found Location</dt>
          <dd>${esc(itemLocation(item))}</dd>

          <dt>Found By (User ID)</dt>
          <dd>${esc(item.found_by ?? '-')}</dd>

          <dt>Status</dt>
          <dd>${esc(status)}</dd>

          <dt>Storage / Remarks</dt>
          <dd>${esc(item.remarks || '-')}</dd>

          <dt>Claimant Name</dt>
          <dd>${esc(item.claimant_name || '-')}</dd>

          <dt>Claimant Contact</dt>
          <dd>${item.claimant_contact ? 'Recorded' : '-'}</dd>

          <dt>Ownership Verified</dt>
          <dd>${item.ownership_verified ? 'Yes' : 'No'}</dd>

          <dt>Verified By (User ID)</dt>
          <dd>${esc(item.verified_by ?? '-')}</dd>

          <dt>Verified At</dt>
          <dd>${esc(formatDate(item.verified_at))}</dd>

          <dt>Claimed At</dt>
          <dd>${esc(formatDate(item.claimed_at))}</dd>

          <dt>Closed At</dt>
          <dd>${esc(formatDate(item.closed_at))}</dd>
        </dl>

        <div class="btnrow">
          ${actions}

          <button
            type="button"
            class="btn"
            id="found-close-detail">
            Close
          </button>
        </div>

      </section>
    `;

    $('found-close-detail').onclick = () => {
      selectedId = null;
      container.innerHTML = '';
    };

    if ($('found-claim')) {
      $('found-claim').onclick = () =>
        claimItem(item.found_item_id);
    }

    if ($('found-close-record')) {
      $('found-close-record').onclick = () =>
        closeItem(item.found_item_id);
    }

    container.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest'
    });
  }

  // ==========================================
  // CLAIM FOUND ITEM
  // ==========================================

  async function claimItem(itemId) {
    if (busy) return;

    const nameInput = prompt('Enter claimant full name:');

    if (nameInput === null) return;

    const claimantName = V.clean(nameInput);

    if (
      claimantName.length < 2 ||
      claimantName.length > 100 ||
      !V.name.test(claimantName)
    ) {
      toast('Enter a valid claimant name.');
      return;
    }

    const contactInput = prompt(
      'Enter claimant contact number (09XXXXXXXXX):'
    );

    if (contactInput === null) return;

    const claimantContact = V.digits(contactInput);

    if (!V.phone(claimantContact)) {
      toast('Enter a valid 11-digit Philippine mobile number.');
      return;
    }

    const confirmed = confirm(
      'Confirm that you have verified the claimant identity ' +
      'and ownership of this item.\n\n' +
      'Only continue after completing the required checks.'
    );

    if (!confirmed) return;

    busy = true;

    try {
      await API.request(
        `/lost-found/${encodeURIComponent(itemId)}/claim`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            claimantName,
            claimantContact,
            ownershipVerified: true
          })
        }
      );

      await loadData();
      renderList();

      toast('Found item claimed successfully.');

    } catch (error) {
      console.error('Claim found item error:', error);
      toast(errorMessage(error));

    } finally {
      busy = false;
    }
  }

  // ==========================================
  // CLOSE FOUND ITEM
  // ==========================================

  async function closeItem(itemId) {
    if (busy) return;

    if (!confirm(
      'Close this claimed Lost & Found record?'
    )) return;

    busy = true;

    try {
      await API.request(
        `/lost-found/${encodeURIComponent(itemId)}/close`,
        {
          method: 'PATCH',
          body: JSON.stringify({})
        }
      );

      await loadData();
      renderList();

      toast('Found item record closed successfully.');

    } catch (error) {
      console.error('Close found item error:', error);
      toast(errorMessage(error));

    } finally {
      busy = false;
    }
  }

  // ==========================================
  // REGISTER FOUND ITEM
  // ==========================================

  function renderCreateForm() {
    const roomOptions = hotelRooms.map(room => `
      <option value="${esc(room.roomId)}">
        Room ${esc(room.roomNumber)}
        (${esc(room.roomType)})
      </option>
    `).join('');

    view.innerHTML =
      header('Register Found Item') +
      `
      <form id="found-api-form" class="panel" novalidate>

        <h2>Item Details</h2>

        <div class="field">
          <label for="found-room">Room</label>

          <select id="found-room" name="roomId" required>
            <option value="">Select room</option>
            ${roomOptions}
          </select>
        </div>

        <div class="field">
          <label for="found-name">Item Name</label>

          <input
            id="found-name"
            name="itemName"
            maxlength="80"
            required
            placeholder="e.g. Black Wallet">
        </div>

        <div class="field">
          <label for="found-description">Description</label>

          <textarea
            id="found-description"
            name="description"
            maxlength="500"></textarea>
        </div>

        <div class="field">
          <label for="found-location">Location Found</label>

          <input
            id="found-location"
            name="locationFound"
            maxlength="100"
            required
            placeholder="e.g. Room 104">
        </div>

        <div class="field">
          <label for="found-remarks">Storage / Remarks</label>

          <textarea
            id="found-remarks"
            name="remarks"
            maxlength="500"
            placeholder="e.g. Secured at front desk safe"></textarea>
        </div>

        <p
          id="found-error"
          class="msg-line"
          role="alert"></p>

        <div class="btnrow">
          <button type="submit" class="btn btn-dark">
            Register Item
          </button>

          <a class="btn" href="#">
            Cancel
          </a>
        </div>

      </form>
      `;

    const form = $('found-api-form');

    // Keep location consistent with the selected room.
    $('found-room').onchange = () => {
      const room = hotelRooms.find(
        r => Number(r.roomId) === Number($('found-room').value)
      );

      $('found-location').value =
        room ? `Room ${room.roomNumber}` : '';
    };

    form.onsubmit = async event => {
      event.preventDefault();

      if (busy) return;

      const data = Object.fromEntries(new FormData(form));
      const errorBox = $('found-error');

      const roomId = Number(data.roomId);
      const itemName = V.clean(data.itemName);
      const description = V.clean(data.description);
      const remarks = V.clean(data.remarks);

      const room = hotelRooms.find(
        r => Number(r.roomId) === roomId
      );

      if (!room) {
        errorBox.textContent = 'Select a valid room.';
        return;
      }

      if (
        itemName.length < 3 ||
        itemName.length > 80 ||
        !V.text.test(itemName)
      ) {
        errorBox.textContent =
          'Item name must contain 3-80 characters and include letters or numbers.';
        return;
      }

      const locationFound = `Room ${room.roomNumber}`;

      busy = true;

      const submitButton = form.querySelector('[type="submit"]');
      submitButton.disabled = true;
      errorBox.textContent = '';

      try {
        await API.request('/lost-found', {
          method: 'POST',
          body: JSON.stringify({
            roomId,
            itemName,
            description,
            locationFound,
            remarks
          })
        });

        toast('Found item registered successfully.');

        location.hash = '';
        await loadData();
        renderList();

      } catch (error) {
        console.error('Register found item error:', error);
        errorBox.textContent = errorMessage(error);

      } finally {
        busy = false;

        if (submitButton.isConnected) {
          submitButton.disabled = false;
        }
      }
    };
  }

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  try {
    view.innerHTML =
      header('Lost & Found') +
      '<section class="panel"><p>Loading found items...</p></section>';

    await loadData();

    if (location.hash === '#new') {
      renderCreateForm();
    } else {
      renderList();
    }

  } catch (error) {
    console.error('Lost & Found loading error:', error);

    view.innerHTML =
      header('Lost & Found') +
      `
      <section class="panel">
        <h2>Unable to Load Found Items</h2>

        <p>${esc(errorMessage(error))}</p>

        <button
          type="button"
          class="btn"
          id="found-retry">
          Retry
        </button>
      </section>
      `;

    $('found-retry').onclick = lostFoundApiView;
  }
}

// ==========================================
// PHASE 7 - INCIDENT REPORTS API FRONTEND
// ==========================================

async function incidentApiView() {
  const view = $('view');
  const API = window.HMSApi;

  if (!API?.enabled()) {
    view.innerHTML =
      header('Incident Reports') +
      '<section class="panel"><p>Incident Reports API is not enabled.</p></section>';
    return;
  }

  let incidents = [];
  let hotelRooms = [];
  let busy = false;
  let selectedId = null;
  let filter = 'All';
  let query = '';

  const statusLabels = {
    pending: 'Reported',
    in_progress: 'In Progress',
    completed: 'Resolved'
  };

  const statusClasses = {
    pending: 'pending',
    in_progress: 'progress',
    completed: 'done'
  };

  function errorMessage(error) {
    if (error?.status === 401) {
      return 'Session expired. Please sign in again.';
    }

    if (error?.status === 403) {
      return 'You do not have permission.';
    }

    return error?.message || 'Incident request failed.';
  }

  function formatDate(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('en-PH', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  }

  function incidentLocation(incident) {
    return `Room ${incident.rooms?.room_number || 'Unknown'}`;
  }

  function displayStatus(incident) {
    return pill(
      statusClasses[incident.report_status] || 'muted',
      statusLabels[incident.report_status] || 'Unknown'
    );
  }

  async function loadData() {
    const [incidentResult, roomResult] = await Promise.all([
      API.request('/incidents'),
      API.request('/rooms')
    ]);

    if (
      !Array.isArray(incidentResult.incidents) ||
      !Array.isArray(roomResult.rooms)
    ) {
      throw new Error('Invalid Incident API response.');
    }

    incidents = incidentResult.incidents.filter(
      incident => incident.report_category === 'incident'
    );

    hotelRooms = roomResult.rooms;
  }

  // ==========================================
  // INCIDENT LIST
  // ==========================================

  function renderList() {
    const reported = incidents.filter(
      incident => incident.report_status === 'pending'
    ).length;

    const inProgress = incidents.filter(
      incident => incident.report_status === 'in_progress'
    ).length;

    const resolved = incidents.filter(
      incident => incident.report_status === 'completed'
    ).length;

    const filtered = incidents.filter(incident => {
      const status = statusLabels[incident.report_status];

      const matchesStatus =
        filter === 'All' || status === filter;

      const searchText = [
        incident.report_id,
        incidentLocation(incident),
        incident.incident_type,
        incident.description,
        incident.urgency_level
      ].join(' ').toLowerCase();

      return matchesStatus &&
        searchText.includes(query.toLowerCase());
    });

    const rows = filtered.map(incident => `
      <tr>
        <td>
          ${esc('INC-' + String(incident.report_id).padStart(2, '0'))}
        </td>

        <td>${esc(incidentLocation(incident))}</td>

        <td>${esc(incident.incident_type || '-')}</td>

        <td>
          ${pill(
            'u-' + incident.urgency_level,
            incident.urgency_level || '-'
          )}
        </td>

        <td>${displayStatus(incident)}</td>

        <td>${esc(formatDate(incident.reported_at))}</td>

        <td>
          <button
            type="button"
            class="btn sm"
            data-incident-view="${esc(incident.report_id)}">
            View
          </button>
        </td>
      </tr>
    `);

    view.innerHTML =
      header('Incident Reports', 'Report incident') +
      stats([
        ['Reported', reported],
        ['In Progress', inProgress],
        ['Resolved', resolved],
        ['All', incidents.length]
      ], true) +
      `
      <section class="panel">

        <div class="tools">
          <input
            id="incident-search"
            type="search"
            maxlength="60"
            placeholder="Search incident reports"
            value="${esc(query)}"
          >

          <select id="incident-filter">
            ${['All', 'Reported', 'In Progress', 'Resolved']
              .map(status => `
                <option
                  value="${esc(status)}"
                  ${filter === status ? 'selected' : ''}>
                  ${esc(status)}
                </option>
              `).join('')}
          </select>
        </div>

        <h2>Incident Reports</h2>

        ${table(
          [
            'ID',
            'Location',
            'Type',
            'Urgency',
            'Status',
            'Time',
            'Action'
          ],
          rows,
          'No incident reports found.'
        )}

      </section>

      <section id="incident-detail"></section>
      `;

    $('incident-search').oninput = event => {
      query = event.target.value;
      renderList();

      const search = $('incident-search');
      search.focus();
      search.setSelectionRange(query.length, query.length);
    };

    $('incident-filter').onchange = event => {
      filter = event.target.value;
      renderList();
    };

    view.querySelectorAll('[data-filter]').forEach(button => {
      button.onclick = () => {
        filter = button.dataset.filter;
        renderList();
      };
    });

    view.querySelectorAll('[data-incident-view]').forEach(button => {
      button.onclick = () => {
        selectedId = Number(button.dataset.incidentView);
        renderDetail();
      };
    });

    if (selectedId !== null) {
      renderDetail();
    }
  }

  // ==========================================
  // INCIDENT DETAILS
  // ==========================================

  function renderDetail() {
    const container = $('incident-detail');

    if (!container) return;

    const incident = incidents.find(
      item => Number(item.report_id) === selectedId
    );

    if (!incident) {
      container.innerHTML = '';
      return;
    }

    let action = '';

    if (incident.report_status === 'pending') {
      action = `
        <button
          type="button"
          class="btn btn-dark"
          id="incident-start">
          Start Investigation
        </button>
      `;
    }

    if (incident.report_status === 'in_progress') {
      action = `
        <button
          type="button"
          class="btn btn-dark"
          id="incident-resolve">
          Mark Resolved
        </button>
      `;
    }

    container.innerHTML = `
      <section class="panel det">

        <div class="dethead">
          <div>
            <h2>
              INC-${esc(String(incident.report_id).padStart(2, '0'))}:
              ${esc(incidentLocation(incident))}
            </h2>

            <p>
              ${esc(incident.incident_type || '-')}
              |
              ${esc(formatDate(incident.reported_at))}
            </p>
          </div>

          <div>${displayStatus(incident)}</div>
        </div>

        <p>${esc(incident.description || '-')}</p>

        <dl>
          <dt>Urgency</dt>
          <dd>${esc(incident.urgency_level || '-')}</dd>

          <dt>Status</dt>
          <dd>
            ${esc(statusLabels[incident.report_status] || '-')}
          </dd>

          <dt>Reported By (User ID)</dt>
          <dd>${esc(incident.user_id ?? '-')}</dd>

          <dt>Resolution Notes</dt>
          <dd>${esc(incident.resolution_notes || '-')}</dd>

          <dt>Resolved At</dt>
          <dd>${esc(formatDate(incident.resolved_at))}</dd>

          <dt>Verified By (User ID)</dt>
          <dd>${esc(incident.verified_by ?? '-')}</dd>

          <dt>Verified At</dt>
          <dd>${esc(formatDate(incident.verified_at))}</dd>
        </dl>

        <div class="btnrow">
          ${action}

          <button
            type="button"
            class="btn"
            id="incident-close">
            Close
          </button>
        </div>

      </section>
    `;

    $('incident-close').onclick = () => {
      selectedId = null;
      container.innerHTML = '';
    };

    if ($('incident-start')) {
      $('incident-start').onclick = () =>
        updateIncidentStatus(incident.report_id, 'in_progress');
    }

    if ($('incident-resolve')) {
      $('incident-resolve').onclick = () =>
        updateIncidentStatus(incident.report_id, 'completed');
    }

    container.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest'
    });
  }

  // ==========================================
  // UPDATE INCIDENT STATUS
  // ==========================================

  async function updateIncidentStatus(reportId, status) {
    if (busy) return;

    let resolutionNotes = '';

    if (status === 'completed') {
      const response = prompt(
        'Enter incident resolution notes (10-500 characters):'
      );

      if (response === null) return;

      resolutionNotes = V.clean(response);

      if (
        resolutionNotes.length < 10 ||
        resolutionNotes.length > 500
      ) {
        toast('Resolution notes must contain 10-500 characters.');
        return;
      }
    }

    const confirmed = confirm(
      status === 'completed'
        ? 'Mark this incident as resolved?'
        : 'Start investigating this incident?'
    );

    if (!confirmed) return;

    busy = true;

    try {
      await API.request(
        `/incidents/${encodeURIComponent(reportId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            ...(status === 'completed'
              ? { resolutionNotes }
              : {})
          })
        }
      );

      await loadData();
      renderList();

      toast('Incident status updated successfully.');

    } catch (error) {
      console.error('Incident status error:', error);
      toast(errorMessage(error));

    } finally {
      busy = false;
    }
  }

  // ==========================================
  // CREATE INCIDENT FORM
  // ==========================================

  function renderCreateForm() {
    const roomOptions = hotelRooms.map(room => `
      <option value="${esc(room.roomId)}">
        Room ${esc(room.roomNumber)}
        (${esc(room.roomType)})
      </option>
    `).join('');

    const supportedTypes = [
      'Hazard',
      'Damage',
      'Guest complaint',
      'Other'
    ];

    view.innerHTML =
      header('Report Incident') +
      `
      <form id="incident-api-form" class="panel" novalidate>

        <h2>Incident Details</h2>

        <div class="field">
          <label for="incident-room">Room</label>

          <select id="incident-room" name="roomId" required>
            <option value="">Select room</option>
            ${roomOptions}
          </select>
        </div>

        <div class="field">
          <label for="incident-type">Incident Type</label>

          <select id="incident-type" name="incidentType" required>
            <option value="">Select incident type</option>

            ${supportedTypes.map(type => `
              <option value="${esc(type)}">
                ${esc(type)}
              </option>
            `).join('')}
          </select>
        </div>

        <div class="field">
          <label for="incident-urgency">Urgency</label>

          <select id="incident-urgency" name="urgency" required>
            <option value="Normal">Normal</option>
            <option value="Low">Low</option>
          </select>
        </div>

        <div class="field">
          <label for="incident-description">Details</label>

          <textarea
            id="incident-description"
            name="description"
            maxlength="400"
            required
            placeholder="Describe what happened"></textarea>
        </div>

        <p class="msg-line">
          High/Emergency incidents require additional room safety
          checks and are not yet available in this form.
        </p>

        <p
          id="incident-error"
          class="msg-line"
          role="alert"></p>

        <div class="btnrow">
          <button type="submit" class="btn btn-dark">
            Submit Report
          </button>

          <a class="btn" href="#">
            Cancel
          </a>
        </div>

      </form>
      `;

    $('incident-api-form').onsubmit = async event => {
      event.preventDefault();

      if (busy) return;

      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form));
      const errorBox = $('incident-error');

      const roomId = Number(data.roomId);
      const description = V.clean(data.description);

      if (!hotelRooms.some(room =>
        Number(room.roomId) === roomId
      )) {
        errorBox.textContent = 'Select a valid room.';
        return;
      }

      if (!supportedTypes.includes(data.incidentType)) {
        errorBox.textContent = 'Select a valid incident type.';
        return;
      }

      if (!['Low', 'Normal'].includes(data.urgency)) {
        errorBox.textContent = 'Select a valid urgency.';
        return;
      }

      if (
        description.length < 10 ||
        description.length > 400 ||
        !V.text.test(description)
      ) {
        errorBox.textContent =
          'Description must contain 10-400 characters and include words.';
        return;
      }

      busy = true;

      const submitButton = form.querySelector('[type="submit"]');
      submitButton.disabled = true;
      errorBox.textContent = '';

      try {
        await API.request('/incidents', {
          method: 'POST',
          body: JSON.stringify({
            roomId,
            incidentType: data.incidentType,
            description,
            urgency: data.urgency
          })
        });

        toast('Incident report created successfully.');

        location.hash = '';
        await loadData();
        renderList();

      } catch (error) {
        console.error('Create incident error:', error);
        errorBox.textContent = errorMessage(error);

      } finally {
        busy = false;

        if (submitButton.isConnected) {
          submitButton.disabled = false;
        }
      }
    };
  }

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  try {
    view.innerHTML =
      header('Incident Reports') +
      '<section class="panel"><p>Loading incident reports...</p></section>';

    await loadData();

    if (location.hash === '#new') {
      renderCreateForm();
    } else {
      renderList();
    }

  } catch (error) {
    console.error('Incident loading error:', error);

    view.innerHTML =
      header('Incident Reports') +
      `
      <section class="panel">
        <h2>Unable to Load Incident Reports</h2>

        <p>${esc(errorMessage(error))}</p>

        <button
          type="button"
          class="btn"
          id="incident-retry">
          Retry
        </button>
      </section>
      `;

    $('incident-retry').onclick = incidentApiView;
  }
}

  // ==========================================
// PHASE 6 - SUPABASE REPAIR REQUESTS
// ==========================================

async function repairApiView() {
  const view = $('view');
  const API = window.HMSApi;

  if (!API?.enabled()) {
    view.innerHTML = header('Repair Requests') +
      '<section class="panel"><p>Maintenance API is not enabled.</p></section>';
    return;
  }

  let reports = [];
  let hotelRooms = [];
  let busy = false;
  let selectedId = null;
  let filter = 'All';
  let query = '';

  const statusLabels = {
    pending: 'Pending',
    in_progress: 'In Progress',
    completed: 'Completed'
  };

  const statusClasses = {
    pending: 'pending',
    in_progress: 'progress',
    completed: 'done'
  };

  function errorMessage(error) {
    if (error?.status === 401) {
      return 'Session expired. Please sign in again.';
    }

    if (error?.status === 403) {
      return 'You do not have permission.';
    }

    return error?.message || 'Maintenance request failed.';
  }

  function formatDate(value) {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('en-PH', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  }

  function reportLocation(report) {
    return `Room ${report.rooms?.room_number || 'Unknown'}`;
  }

  function displayStatus(report) {
    const status = report.report_status;

    return pill(
      statusClasses[status] || 'muted',
      statusLabels[status] || status
    );
  }

  async function loadData() {
    const [repairResult, roomResult] = await Promise.all([
      API.request('/maintenance'),
      API.request('/rooms')
    ]);

    if (
      !Array.isArray(repairResult.reports) ||
      !Array.isArray(roomResult.rooms)
    ) {
      throw new Error('Invalid Maintenance API response.');
    }

    reports = repairResult.reports.filter(
      report => report.report_category === 'repair'
    );

    hotelRooms = roomResult.rooms;
  }

  function renderList() {
    const pending = reports.filter(
      report => report.report_status === 'pending'
    ).length;

    const inProgress = reports.filter(
      report => report.report_status === 'in_progress'
    ).length;

    const completed = reports.filter(
      report => report.report_status === 'completed'
    ).length;

    const filtered = reports.filter(report => {
      const status = statusLabels[report.report_status];

      const matchesStatus =
        filter === 'All' || status === filter;

      const searchText = [
        report.report_id,
        reportLocation(report),
        report.incident_type,
        report.description,
        report.assigned_personnel
      ].join(' ').toLowerCase();

      return matchesStatus &&
        searchText.includes(query.toLowerCase());
    });

    const rows = filtered.map(report => `
      <tr>
        <td>${esc('REP-' + String(report.report_id).padStart(2, '0'))}</td>
        <td>${esc(reportLocation(report))}</td>
        <td>${esc(report.incident_type || '-')}</td>
        <td>${pill('u-' + report.urgency_level, report.urgency_level || '-')}</td>
        <td>${displayStatus(report)}</td>
        <td>${esc(formatDate(report.reported_at))}</td>
        <td>
          <button type="button"
            class="btn sm"
            data-repair-view="${esc(report.report_id)}">
            View
          </button>
        </td>
      </tr>
    `);

    view.innerHTML =
      header('Repair Requests', 'New repair request') +
      stats([
        ['Pending', pending],
        ['In Progress', inProgress],
        ['Completed', completed],
        ['All', reports.length]
      ], true) +
      `
      <section class="panel">
        <div class="tools">
          <input
            id="repair-search"
            type="search"
            maxlength="60"
            placeholder="Search repair requests"
            value="${esc(query)}"
          >

          <select id="repair-filter">
            ${['All', 'Pending', 'In Progress', 'Completed']
              .map(status => `
                <option value="${esc(status)}"
                  ${filter === status ? 'selected' : ''}>
                  ${esc(status)}
                </option>
              `).join('')}
          </select>
        </div>

        <h2>Repair Requests</h2>

        <div id="repair-records">
          ${table(
            [
              'ID',
              'Location',
              'Issue',
              'Urgency',
              'Status',
              'Time',
              'Action'
            ],
            rows,
            'No repair requests found.'
          )}
        </div>
      </section>

      <section id="repair-detail"></section>
      `;

    $('repair-search').oninput = event => {
      query = event.target.value;
      renderList();

      const search = $('repair-search');
      search.focus();
      search.setSelectionRange(query.length, query.length);
    };

    $('repair-filter').onchange = event => {
      filter = event.target.value;
      renderList();
    };

    view.querySelectorAll('[data-filter]').forEach(button => {
      button.onclick = () => {
        filter = button.dataset.filter;
        renderList();
      };
    });

    view.querySelectorAll('[data-repair-view]').forEach(button => {
      button.onclick = () => {
        selectedId = Number(button.dataset.repairView);
        renderDetail();
      };
    });

    if (selectedId !== null) {
      renderDetail();
    }
  }

  function renderDetail() {
    const container = $('repair-detail');

    if (!container) return;

    const report = reports.find(
      item => Number(item.report_id) === selectedId
    );

    if (!report) {
      container.innerHTML = '';
      return;
    }

    let action = '';

    if (report.report_status === 'pending') {
      action = `
        <button type="button"
          class="btn btn-dark"
          id="repair-start">
          Start Repair
        </button>
      `;
    }

    if (report.report_status === 'in_progress') {
      action = `
        <button type="button"
          class="btn btn-dark"
          id="repair-complete">
          Mark Completed
        </button>
      `;
    }

    container.innerHTML = `
      <section class="panel det">
        <div class="dethead">
          <div>
            <h2>
              REP-${esc(String(report.report_id).padStart(2, '0'))}:
              ${esc(reportLocation(report))}
            </h2>

            <p>
              ${esc(report.incident_type || '-')}
              |
              ${esc(formatDate(report.reported_at))}
            </p>
          </div>

          <div>
            ${displayStatus(report)}
          </div>
        </div>

        <p>${esc(report.description || '-')}</p>

        <dl>
          <dt>Urgency</dt>
          <dd>${esc(report.urgency_level || '-')}</dd>

          <dt>Assigned Personnel</dt>
          <dd>${esc(report.assigned_personnel || 'Not assigned')}</dd>

          <dt>Status</dt>
          <dd>${esc(statusLabels[report.report_status] || '-')}</dd>

          <dt>Resolution Notes</dt>
          <dd>${esc(report.resolution_notes || '-')}</dd>

          <dt>Resolved At</dt>
          <dd>${esc(formatDate(report.resolved_at))}</dd>
        </dl>

        <div class="btnrow">
          ${action}

          <button type="button"
            class="btn"
            id="repair-close">
            Close
          </button>
        </div>
      </section>
    `;

    $('repair-close').onclick = () => {
      selectedId = null;
      container.innerHTML = '';
    };

    if ($('repair-start')) {
      $('repair-start').onclick = () =>
        updateRepairStatus(report.report_id, 'in_progress');
    }

    if ($('repair-complete')) {
      $('repair-complete').onclick = () =>
        updateRepairStatus(report.report_id, 'completed');
    }

    container.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest'
    });
  }

  async function updateRepairStatus(reportId, status) {
    if (busy) return;

    let resolutionNotes = '';

    if (status === 'completed') {
      const response = prompt(
        'Enter repair resolution notes (minimum 10 characters):'
      );

      if (response === null) return;

      resolutionNotes = V.clean(response);

      if (resolutionNotes.length < 10 ||
          resolutionNotes.length > 500) {
        toast('Resolution notes must contain 10-500 characters.');
        return;
      }
    }

    if (!confirm(
      status === 'completed'
        ? 'Mark this repair as completed?'
        : 'Start this repair?'
    )) return;

    busy = true;

    try {
      await API.request(
        `/maintenance/${encodeURIComponent(reportId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            ...(status === 'completed' ? { resolutionNotes } : {})
          })
        }
      );

      await loadData();
      renderList();

      toast('Repair status updated successfully.');

    } catch (error) {
      console.error('Repair status error:', error);
      toast(errorMessage(error));

    } finally {
      busy = false;
    }
  }

  function renderCreateForm() {
    const roomOptions = hotelRooms.map(room => `
      <option value="${esc(room.roomId)}">
        Room ${esc(room.roomNumber)}
        (${esc(room.roomType)})
      </option>
    `).join('');

    view.innerHTML =
      header('New Repair Request') +
      `
      <form id="repair-api-form" class="panel" novalidate>
        <h2>Repair Details</h2>

        <div class="field">
          <label for="repair-room">Room</label>

          <select id="repair-room" name="roomId" required>
            <option value="">Select room</option>
            ${roomOptions}
          </select>
        </div>

        <div class="field">
          <label for="repair-type">Issue Type</label>

          <select id="repair-type" name="issueType" required>
            <option value="">Select issue type</option>

            ${RTYPES.map(type => `
              <option value="${esc(type)}">${esc(type)}</option>
            `).join('')}
          </select>
        </div>

        <div class="field">
          <label for="repair-staff">Assign To (optional)</label>

          <select id="repair-staff" name="assignedPersonnel">
            <option value="">Not assigned</option>

            ${STAFF.map(name => `
              <option value="${esc(name)}">${esc(name)}</option>
            `).join('')}
          </select>
        </div>

        <div class="field">
          <label for="repair-urgency">Urgency</label>

          <select id="repair-urgency" name="urgency" required>
            ${URG.map(level => `
              <option value="${esc(level)}"
                ${level === 'Normal' ? 'selected' : ''}>
                ${esc(level)}
              </option>
            `).join('')}
          </select>
        </div>

        <div class="field">
          <label for="repair-description">Details</label>

          <textarea
            id="repair-description"
            name="description"
            maxlength="400"
            required
          ></textarea>
        </div>

        <p id="repair-error" class="msg-line" role="alert"></p>

        <div class="btnrow">
          <button type="submit" class="btn btn-dark">
            Submit Request
          </button>

          <a class="btn" href="#">
            Cancel
          </a>
        </div>
      </form>
      `;

    $('repair-api-form').onsubmit = async event => {
      event.preventDefault();

      if (busy) return;

      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form));
      const errorBox = $('repair-error');

      const roomId = Number(data.roomId);
      const description = V.clean(data.description);

      if (!hotelRooms.some(room =>
        Number(room.roomId) === roomId
      )) {
        errorBox.textContent = 'Select a valid room.';
        return;
      }

      if (!RTYPES.includes(data.issueType)) {
        errorBox.textContent = 'Select a valid issue type.';
        return;
      }

      if (!URG.includes(data.urgency)) {
        errorBox.textContent = 'Select a valid urgency.';
        return;
      }

      if (
        data.assignedPersonnel &&
        !STAFF.includes(data.assignedPersonnel)
      ) {
        errorBox.textContent = 'Select a valid staff member.';
        return;
      }

      if (
        description.length < 10 ||
        description.length > 400 ||
        !V.text.test(description)
      ) {
        errorBox.textContent =
          'Description must contain 10-400 characters and include words.';
        return;
      }

      busy = true;

      const submitButton = form.querySelector('[type="submit"]');
      submitButton.disabled = true;
      errorBox.textContent = '';

      try {
        await API.request('/maintenance', {
          method: 'POST',
          body: JSON.stringify({
            roomId,
            issueType: data.issueType,
            description,
            urgency: data.urgency,
            assignedPersonnel: data.assignedPersonnel || ''
          })
        });

        toast('Repair request created successfully.');

        location.hash = '';
        await loadData();
        renderList();

      } catch (error) {
        console.error('Create repair error:', error);
        errorBox.textContent = errorMessage(error);

      } finally {
        busy = false;

        if (submitButton.isConnected) {
          submitButton.disabled = false;
        }
      }
    };
  }

  try {
    view.innerHTML =
      header('Repair Requests') +
      '<section class="panel"><p>Loading repair requests...</p></section>';

    await loadData();

    if (location.hash === '#new') {
      renderCreateForm();
    } else {
      renderList();
    }

  } catch (error) {
    console.error('Maintenance loading error:', error);

    view.innerHTML =
      header('Repair Requests') +
      `
      <section class="panel">
        <h2>Unable to Load Repair Requests</h2>

        <p>${esc(errorMessage(error))}</p>

        <button type="button"
          class="btn"
          id="repair-retry">
          Retry
        </button>
      </section>
      `;

    $('repair-retry').onclick = repairApiView;
  }
}

  async function housekeepingView() {
  const view = $('view');
  const API = window.HMSApi;

  if (!API?.enabled()) {
    view.innerHTML = header('Housekeeping | Room Cleaning') +
      '<section class="panel"><p>Housekeeping API is not enabled.</p></section>';
    return;
  }

  let tasks = [];
  let hotelRooms = [];
  let busy = false;

  const taskStatusLabel = {
    pending: 'Pending',
    in_progress: 'In Progress',
    cleaned: 'Cleaned'
  };

  function errorMessage(error) {
    if (error?.status === 401) {
      return 'Session expired. Please sign in again.';
    }

    if (error?.status === 403) {
      return 'You do not have permission.';
    }

    return error?.message || 'Housekeeping request failed.';
  }

  async function loadData() {
    const [taskResult, roomResult] = await Promise.all([
      API.request('/housekeeping'),
      API.request('/rooms')
    ]);

    if (
      !Array.isArray(taskResult.tasks) ||
      !Array.isArray(roomResult.rooms)
    ) {
      throw new Error('Invalid API response.');
    }

    tasks = taskResult.tasks;
    hotelRooms = roomResult.rooms;
  }

  function render() {
    const pending = tasks.filter(
      t => t.task_status === 'pending'
    ).length;

    const progress = tasks.filter(
      t => t.task_status === 'in_progress'
    ).length;

    const cleaned = tasks.filter(
      t => t.task_status === 'cleaned'
    ).length;

    const approved = tasks.filter(
      t => t.approved_at != null
    ).length;

    const rows = tasks.map(task => {
      const id = Number(task.task_id);
      const room = task.rooms?.room_number || 'Unknown';
      const roomStatus = task.rooms?.room_status || 'unknown';
      const taskStatus = task.task_status;
      const inspection = task.inspection_result;
      const isApproved = task.approved_at != null;

      let actions = '';

      if (taskStatus === 'pending') {
        actions = `
          <button type="button" class="btn sm"
            data-hk-action="start"
            data-task-id="${id}">
            Start Cleaning
          </button>
        `;
      } else if (taskStatus === 'in_progress') {
        actions = `
          <button type="button" class="btn sm"
            data-hk-action="cleaned"
            data-task-id="${id}">
            Mark Cleaned
          </button>
        `;
      } else if (
        taskStatus === 'cleaned' &&
        inspection == null
      ) {
        actions = `
          <button type="button" class="btn sm"
            data-hk-action="inspect"
            data-task-id="${id}">
            Inspect Room
          </button>
        `;
      } else if (
        taskStatus === 'cleaned' &&
        inspection === 'passed' &&
        !isApproved
      ) {
        actions = `
          <button type="button" class="btn sm"
            data-hk-action="approve"
            data-task-id="${id}">
            Approve
          </button>
        `;
      } else if (isApproved) {
        actions = '<span>Approved</span>';
      } else if (inspection === 'failed') {
        actions = `
          <button type="button" class="btn sm"
            data-hk-action="rework"
            data-task-id="${id}">
            Rework Cleaning
          </button>
        `;
      }

      // Inspection history is available for every task.
      actions += `
        <button type="button" class="btn sm"
          data-hk-action="history"
          data-task-id="${id}">
          View History
        </button>
      `;

      return `
        <tr>
          <td>${esc(room)}</td>
          <td>${esc(task.task_type || '-')}</td>
          <td>${esc(task.assigned_staff_name || '-')}</td>
          <td>${esc(task.priority || '-')}</td>
          <td>${statusPill(roomStatus)}</td>
          <td>
            ${pill(
              SP[taskStatusLabel[taskStatus]] || 'muted',
              taskStatusLabel[taskStatus] || taskStatus
            )}
          </td>
          <td>${esc(inspection || 'Not inspected')}</td>
          <td>${isApproved ? 'Approved' : 'Not approved'}</td>
          <td>${actions}</td>
        </tr>
      `;
    });

    view.innerHTML =
      header('Housekeeping | Room Cleaning') +
      stats([
        ['Pending', pending],
        ['In Progress', progress],
        ['Cleaned', cleaned],
        ['Approved', approved]
      ]) +
      `
      <section class="panel">
        <div class="top">
          <h2>Housekeeping Tasks</h2>

          <button type="button"
            class="btn btn-dark"
            id="hk-create">
            + Create Housekeeping Task
          </button>
        </div>

        ${table(
          [
            'Room',
            'Task',
            'Assigned Staff',
            'Priority',
            'Room Status',
            'Task Status',
            'Inspection',
            'Approval',
            'Action'
          ],
          rows,
          'No housekeeping tasks found.'
        )}
      </section>

      <section id="hk-history-container"></section>

      <section id="hk-form-container"></section>
      `;

    $('hk-create').onclick = showCreateForm;
  }

  // ==========================================
  // INSPECTION HISTORY
  // ==========================================

  async function showInspectionHistory(taskId) {
    const container = $('hk-history-container');

    const task = tasks.find(
      t => Number(t.task_id) === taskId
    );

    const roomNumber = task?.rooms?.room_number || 'Unknown';

    container.innerHTML = `
      <section class="panel">
        <h2>Inspection History</h2>
        <p>Loading inspection records...</p>
      </section>
    `;

    container.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });

    try {
      const result = await API.request(
        `/housekeeping/${encodeURIComponent(taskId)}/inspection-history`
      );

      if (!Array.isArray(result.inspections)) {
        throw new Error('Invalid inspection history response.');
      }

      const inspections = result.inspections;

      const historyRows = inspections.map(record => {
        const resultLabel =
          record.inspection_result === 'passed'
            ? 'Passed'
            : record.inspection_result === 'failed'
              ? 'Failed'
              : 'Unknown';

        const statusClass =
          record.inspection_result === 'passed'
            ? 'done'
            : 'pending';

        const inspectedDate = record.inspected_at
          ? new Date(record.inspected_at)
          : null;

        const formattedDate =
          inspectedDate &&
          !Number.isNaN(inspectedDate.getTime())
            ? inspectedDate.toLocaleString('en-PH', {
                dateStyle: 'medium',
                timeStyle: 'short'
              })
            : '-';

        return `
          <tr>
            <td>${esc(record.history_id)}</td>

            <td>
              ${pill(statusClass, resultLabel)}
            </td>

            <td>
              ${esc(record.inspection_notes || '-')}
            </td>

            <td>
              ${esc(record.inspected_by ?? '-')}
            </td>

            <td>
              ${esc(formattedDate)}
            </td>
          </tr>
        `;
      });

      container.innerHTML = `
        <section class="panel">

          <div class="top">
            <h2>
              Inspection History | Room ${esc(roomNumber)}
            </h2>

            <button type="button"
              class="btn"
              id="hk-close-history">
              Close
            </button>
          </div>

          <p>
            Housekeeping Task ID:
            <strong>${esc(taskId)}</strong>
          </p>

          <p>
            Total inspections:
            <strong>${inspections.length}</strong>
          </p>

          ${table(
            [
              'History ID',
              'Result',
              'Inspection Notes',
              'Inspector ID',
              'Inspection Date'
            ],
            historyRows,
            'No inspection history found for this task.'
          )}

        </section>
      `;

      $('hk-close-history').onclick = () => {
        container.innerHTML = '';
      };

    } catch (error) {
      console.error('Inspection history error:', error);

      container.innerHTML = `
        <section class="panel">
          <h2>Unable to Load Inspection History</h2>

          <p>${esc(errorMessage(error))}</p>

          <button type="button"
            class="btn"
            id="hk-close-history">
            Close
          </button>
        </section>
      `;

      $('hk-close-history').onclick = () => {
        container.innerHTML = '';
      };
    }
  }

  // ==========================================
  // CREATE HOUSEKEEPING TASK
  // ==========================================

  function showCreateForm() {
    const container = $('hk-form-container');

    const roomOptions = hotelRooms.map(room => `
      <option value="${esc(room.roomId)}">
        Room ${esc(room.roomNumber)}
        (${esc(room.roomType)})
      </option>
    `).join('');

    container.innerHTML = `
      <form id="hk-create-form" class="panel" novalidate>

        <h2>Create Housekeeping Task</h2>

        <div class="field">
          <label for="hk-room">Room</label>

          <select id="hk-room" name="roomId" required>
            <option value="">Select room</option>
            ${roomOptions}
          </select>
        </div>

        <div class="field">
          <label for="hk-type">Task Type</label>

          <select id="hk-type" name="taskType" required>
            <option value="">Select task type</option>
            <option value="Regular Cleaning">Regular Cleaning</option>
            <option value="Deep Cleaning">Deep Cleaning</option>
            <option value="Checkout Cleaning">Checkout Cleaning</option>
            <option value="Maintenance Cleaning">Maintenance Cleaning</option>
          </select>
        </div>

        <div class="field">
          <label for="hk-priority">Priority</label>

          <select id="hk-priority" name="priority" required>
            <option value="">Select priority</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </div>

        <div class="field">
          <label for="hk-staff">Assigned Staff</label>

          <select id="hk-staff"
            name="assignedStaffName"
            required>

            <option value="">Select staff</option>

            ${STAFF.map(name => `
              <option value="${esc(name)}">
                ${esc(name)}
              </option>
            `).join('')}

          </select>
        </div>

        <div class="field">
          <label for="hk-date">
            Scheduled Date (optional)
          </label>

          <input id="hk-date"
            name="scheduledDate"
            type="date">
        </div>

        <div class="field">
          <label for="hk-notes">
            Cleaning Notes (optional)
          </label>

          <textarea id="hk-notes"
            name="cleaningNotes"
            maxlength="500"></textarea>
        </div>

        <p id="hk-form-error"
          class="msg-line"
          role="alert"></p>

        <div class="btnrow">
          <button type="submit" class="btn btn-dark">
            Save Task
          </button>

          <button type="button"
            class="btn"
            id="hk-cancel">
            Cancel
          </button>
        </div>

      </form>
    `;

    $('hk-cancel').onclick = () => {
      container.innerHTML = '';
    };

    $('hk-create-form').onsubmit = async event => {
      event.preventDefault();

      if (busy) return;

      const form = event.currentTarget;
      const errorBox = $('hk-form-error');
      const data = Object.fromEntries(new FormData(form));

      const roomId = Number(data.roomId);

      const room = hotelRooms.find(
        r => Number(r.roomId) === roomId
      );

      if (!room) {
        errorBox.textContent = 'Select a valid room.';
        return;
      }

      if (!data.taskType) {
        errorBox.textContent = 'Select a task type.';
        return;
      }

      if (!['low', 'medium', 'high'].includes(data.priority)) {
        errorBox.textContent = 'Select a valid priority.';
        return;
      }

      if (!STAFF.includes(data.assignedStaffName)) {
        errorBox.textContent =
          'Select an assigned staff member.';
        return;
      }

      const hasUnfinishedTask = tasks.some(task =>
        Number(task.room_id) === roomId &&
        (
          task.task_status === 'pending' ||
          task.task_status === 'in_progress' ||
          (
            task.task_status === 'cleaned' &&
            task.approved_at == null
          )
        )
      );

      if (hasUnfinishedTask) {
        errorBox.textContent =
          'This room already has an unfinished housekeeping task.';
        return;
      }

      if (data.scheduledDate) {
        const date = new Date(
          data.scheduledDate + 'T00:00:00Z'
        );

        if (
          Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== data.scheduledDate
        ) {
          errorBox.textContent =
            'Enter a valid scheduled date.';
          return;
        }
      }

      const payload = {
        roomId,
        taskType: data.taskType,
        priority: data.priority,
        assignedStaffName: data.assignedStaffName,
        scheduledDate: data.scheduledDate || null,
        cleaningNotes: data.cleaningNotes.trim()
      };

      busy = true;

      const submitButton = form.querySelector(
        '[type="submit"]'
      );

      submitButton.disabled = true;
      errorBox.textContent = '';

      try {
        await API.request('/housekeeping', {
          method: 'POST',
          body: JSON.stringify(payload)
        });

        await loadData();
        render();

        toast('Housekeeping task created successfully.');

      } catch (error) {
        console.error(
          'Create housekeeping task error:',
          error
        );

        errorBox.textContent = errorMessage(error);

      } finally {
        busy = false;

        if (submitButton.isConnected) {
          submitButton.disabled = false;
        }
      }
    };

    container.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  // ==========================================
  // STATUS UPDATES
  // ==========================================

  async function updateStatus(taskId, status) {
    return API.request(
      `/housekeeping/${encodeURIComponent(taskId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status })
      }
    );
  }

  // ==========================================
  // ROOM INSPECTION
  // ==========================================

  async function inspectTask(taskId) {
    const passed = confirm(
      'Did this room pass housekeeping inspection?\n\n' +
      'OK = Passed\nCancel = Choose failed or abort'
    );

    let inspectionResult;

    if (passed) {
      inspectionResult = 'passed';
    } else {
      const failed = confirm(
        'Record this inspection as FAILED?\n\n' +
        'OK = Failed\nCancel = Abort'
      );

      if (!failed) return false;

      inspectionResult = 'failed';
    }

    const inspectionNotes = prompt(
      'Enter inspection notes (optional):',
      ''
    );

    if (inspectionNotes === null) return false;

    await API.request(
      `/housekeeping/${encodeURIComponent(taskId)}/inspect`,
      {
        method: 'POST',
        body: JSON.stringify({
          inspectionResult,
          inspectionNotes: inspectionNotes.trim()
        })
      }
    );

    return true;
  }

  // ==========================================
  // RECEPTIONIST APPROVAL
  // ==========================================

  async function approveTask(taskId) {
    if (!confirm(
      'Approve this housekeeping task?\n\n' +
      'The database will determine the final room status.'
    )) {
      return false;
    }

    await API.request(
      `/housekeeping/${encodeURIComponent(taskId)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({})
      }
    );

    return true;
  }

  // ==========================================
  // HOUSEKEEPING ACTION HANDLERS
  // ==========================================

  view.onclick = async event => {
    const button = event.target.closest(
      '[data-hk-action]'
    );

    if (!button || busy) return;

    const action = button.dataset.hkAction;
    const taskId = Number(button.dataset.taskId);

    const task = tasks.find(
      t => Number(t.task_id) === taskId
    );

    if (!task) {
      toast('Housekeeping task not found.');
      return;
    }

    busy = true;
    button.disabled = true;

    try {
      let changed = false;

      if (action === 'history') {
        await showInspectionHistory(taskId);
        return;
      }

      if (action === 'start') {
        await updateStatus(taskId, 'in_progress');
        changed = true;

      } else if (action === 'cleaned') {
        await updateStatus(taskId, 'cleaned');
        changed = true;

      } else if (action === 'inspect') {
        changed = await inspectTask(taskId);

      } else if (action === 'approve') {
        changed = await approveTask(taskId);

      } else if (action === 'rework') {
        const confirmed = confirm(
          'Return this housekeeping task for rework?'
        );

        if (!confirmed) return;

        await API.request(
          `/housekeeping/${encodeURIComponent(taskId)}/rework`,
          {
            method: 'PATCH',
            body: JSON.stringify({})
          }
        );

        changed = true;
      }

      if (changed) {
        await loadData();
        render();

        toast('Housekeeping task updated successfully.');
      }

    } catch (error) {
      console.error('Housekeeping API error:', error);
      toast(errorMessage(error));

      try {
        await loadData();
        render();

      } catch (reloadError) {
        console.error(
          'Housekeeping reload error:',
          reloadError
        );
      }

    } finally {
      busy = false;

      if (button.isConnected) {
        button.disabled = false;
      }
    }
  };

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  try {
    await loadData();
    render();

  } catch (error) {
    console.error(
      'Housekeeping loading error:',
      error
    );

    view.innerHTML =
      header('Housekeeping | Room Cleaning') +
      `
      <section class="panel">
        <h2>Unable to load housekeeping tasks</h2>

        <p>${esc(errorMessage(error))}</p>

        <button type="button"
          class="btn"
          id="hk-retry">
          Retry
        </button>
      </section>
      `;

    $('hk-retry').onclick = housekeepingView;
  }
}

// ==========================================
// HOUSEKEEPING DASHBOARD
// SUPABASE HOUSEKEEPING + MAINTENANCE
// ==========================================

async function housekeepingDashboard() {
  const view = $('view');
  const API = window.HMSApi;

  view.innerHTML = `
    <h1>Housekeeping Dashboard</h1>
    <section class="panel">
      <p>Loading housekeeping dashboard...</p>
    </section>
  `;

  if (!API?.enabled()) {
    view.innerHTML = `
      <h1>Housekeeping Dashboard</h1>
      <section class="panel">
        <p>Housekeeping API is not enabled.</p>
      </section>
    `;
    return;
  }

  try {

    // ==========================================
    // LOAD SUPABASE DATA
    // ==========================================

    const [
      taskResult,
      roomResult,
      maintenanceResult
    ] = await Promise.all([
      API.request('/housekeeping'),
      API.request('/rooms'),
      API.request('/maintenance')
    ]);

    if (!Array.isArray(taskResult.tasks)) {
      throw new Error('Invalid housekeeping task response.');
    }

    if (!Array.isArray(roomResult.rooms)) {
      throw new Error('Invalid room inventory response.');
    }

    if (!Array.isArray(maintenanceResult.reports)) {
      throw new Error('Invalid maintenance response.');
    }

    const tasks = taskResult.tasks;
    const hotelRooms = roomResult.rooms;

    const repairReports = maintenanceResult.reports.filter(
      report => report.report_category === 'repair'
    );

    // ==========================================
    // HOUSEKEEPING TASK STATISTICS
    // ==========================================

    const pending = tasks.filter(
      task => task.task_status === 'pending'
    ).length;

    const inProgress = tasks.filter(
      task => task.task_status === 'in_progress'
    ).length;

    const cleaned = tasks.filter(
      task => task.task_status === 'cleaned'
    ).length;

    const approved = tasks.filter(
      task => task.approved_at != null
    ).length;

    // ==========================================
    // ROOM INVENTORY STATISTICS
    // ==========================================

    const countRooms = status =>
      hotelRooms.filter(
        room => room.roomStatus === status
      ).length;

    const totalRooms = hotelRooms.length;

    const availableRooms = countRooms('available');
    const occupiedRooms = countRooms('occupied');
    const reservedRooms = countRooms('reserved');
    const outOfServiceRooms = countRooms('out-of-service');

    // ==========================================
    // ROOMS REQUIRING HOUSEKEEPING
    // ==========================================

    const needsCleaning = tasks.filter(task =>
      task.task_status === 'pending' ||
      task.task_status === 'in_progress' ||
      (
        task.task_status === 'cleaned' &&
        task.approved_at == null
      )
    );

    const cleaningRows = needsCleaning.map(task => {
      const room = task.rooms?.room_number || 'Unknown';

      let status = 'Pending';

      if (task.task_status === 'in_progress') {
        status = 'In Progress';
      }

      if (task.task_status === 'cleaned') {
        status = task.inspection_result === 'failed'
          ? 'Inspection Failed'
          : task.inspection_result === 'passed'
            ? 'Awaiting Approval'
            : 'Awaiting Inspection';
      }

      return `
        <tr>
          <td>${esc(room)}</td>
          <td>${esc(task.task_type || '-')}</td>
          <td>${esc(task.assigned_staff_name || '-')}</td>
          <td>${esc(status)}</td>
        </tr>
      `;
    });

    // ==========================================
    // SUPABASE OPEN REPAIR REQUESTS
    // ==========================================

    const openRepairs = repairReports.filter(
      repair =>
        repair.report_status === 'pending' ||
        repair.report_status === 'in_progress'
    );

    const repairStatusLabels = {
      pending: 'Pending',
      in_progress: 'In Progress',
      completed: 'Completed'
    };

    const repairStatusClasses = {
      pending: 'pending',
      in_progress: 'progress',
      completed: 'done'
    };

    const repairRows = openRepairs
      .slice()
      .sort((a, b) =>
        new Date(b.reported_at) - new Date(a.reported_at)
      )
      .slice(0, 5)
      .map(repair => {

        const reportId =
          'REP-' + String(repair.report_id).padStart(2, '0');

        const roomNumber =
          repair.rooms?.room_number || 'Unknown';

        const status =
          repairStatusLabels[repair.report_status] ||
          repair.report_status;

        const statusClass =
          repairStatusClasses[repair.report_status] ||
          'muted';

        return `
          <tr>
            <td>${esc(reportId)}</td>

            <td>
              Room ${esc(roomNumber)}
            </td>

            <td>
              ${esc(repair.incident_type || '-')}
            </td>

            <td>
              ${pill(
                'u-' + repair.urgency_level,
                repair.urgency_level || '-'
              )}
            </td>

            <td>
              ${pill(statusClass, status)}
            </td>
          </tr>
        `;
      });

    // ==========================================
    // COMPLETE SUPABASE ROOM STATUS BOARD
    // ==========================================

    const board = hotelRooms
      .slice()
      .sort(
        (a, b) =>
          Number(a.roomNumber) - Number(b.roomNumber)
      )
      .map(room => {

        const statusClass = {
          available: 'available',
          reserved: 'reserved',
          occupied: 'occupied',
          cleaning: 'pending',
          'out-of-service': 'out'
        }[room.roomStatus] || '';

        return `
          <span
            class="${esc(statusClass)}"
            title="Room ${esc(room.roomNumber)}: ${esc(room.roomStatus)}"
          >
            ${esc(room.roomNumber)}
          </span>
        `;
      })
      .join('');

    // ==========================================
    // RENDER HOUSEKEEPING DASHBOARD
    // ==========================================

    view.innerHTML = `
      <h1>Housekeeping Dashboard</h1>

      <div class="row four">

        <div class="stat">
          Available Rooms
          <b>${availableRooms}</b>
          of ${totalRooms} rooms
        </div>

        <div class="stat">
          Occupied Rooms
          <b>${occupiedRooms}</b>
          of ${totalRooms} rooms
        </div>

        <div class="stat">
          Reserved Rooms
          <b>${reservedRooms}</b>
          of ${totalRooms} rooms
        </div>

        <div class="stat">
          Out of Service
          <b>${outOfServiceRooms}</b>
          of ${totalRooms} rooms
        </div>

      </div>

      <div class="row two">

        <a class="action" href="housekeeping.html">
          <b>Cleaning Status</b>
          Update room cleaning
        </a>

        <a class="action" href="repairs.html">
          <b>Repair Requests</b>
          Report and track repairs
        </a>

      </div>

      <div class="row two">

        <section class="panel">

          <h2>Rooms Requiring Housekeeping</h2>

          ${table(
            [
              'Room',
              'Task',
              'Assigned Staff',
              'Status'
            ],
            cleaningRows,
            'No rooms currently require housekeeping.'
          )}

        </section>

        <section class="panel">

          <h2>Open Repair Requests</h2>

          <p>
            ${openRepairs.length} open repair request(s)
            from Supabase.
          </p>

          ${table(
            [
              'ID',
              'Location',
              'Issue',
              'Urgency',
              'Status'
            ],
            repairRows,
            'No open repair requests.'
          )}

        </section>

      </div>

      <section class="panel">

        <h2>Room Status Board</h2>

        <p>
          Showing all ${totalRooms} rooms from the
          Supabase database.
        </p>

        <div class="board">
          ${board || '<p>No rooms found.</p>'}
        </div>

      </section>

      <section class="panel">

        <h2>Housekeeping Task Summary</h2>

        <div class="sums">

          <div class="sum">
            <span>Pending</span>
            <b>${pending}</b>
          </div>

          <div class="sum">
            <span>In Progress</span>
            <b>${inProgress}</b>
          </div>

          <div class="sum">
            <span>Cleaned</span>
            <b>${cleaned}</b>
          </div>

          <div class="sum">
            <span>Approved</span>
            <b>${approved}</b>
          </div>

        </div>

      </section>
    `;

    view.onclick = null;

  } catch (error) {

    console.error(
      'Housekeeping dashboard error:',
      error
    );

    view.innerHTML = `
      <h1>Housekeeping Dashboard</h1>

      <section class="panel">

        <h2>Unable to Load Dashboard</h2>

        <p>
          ${esc(
            error?.status === 401
              ? 'Session expired. Please sign in again.'
              : error?.message ||
                'Unable to connect to the dashboard API.'
          )}
        </p>

        <button
          type="button"
          class="btn"
          id="hk-dashboard-retry"
        >
          Retry
        </button>

      </section>
    `;

    $('hk-dashboard-retry').onclick =
      housekeepingDashboard;
  }
}

  function lostFoundDashboard() {
    const S = get(), open = S.incidents.filter(i => i.status !== 'Resolved'), registered = S.found.filter(i => i.status === 'Registered'), claimed = S.found.filter(i => i.status === 'Claimed'), closed = S.found.filter(i => i.status === 'Closed');
    const incidents = S.incidents.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5), found = S.found.slice().sort((a, b) => b.id.localeCompare(a.id)).slice(0, 5);
    $('view').innerHTML = `<h1>Lost &amp; Found Dashboard</h1><div class="row four">${[['Open incidents', open.length, 'Requires attention'], ['Registered items', registered.length, 'Awaiting claim'], ['Claimed items', claimed.length, 'Successfully claimed'], ['Closed records', closed.length, 'Completed records']].map(([a, b, c]) => `<div class="stat">${a}<b>${b}</b>${c}</div>`).join('')}</div><div class="row two"><a class="action" href="incidents.html"><b>Incident Reports</b>Report and monitor hotel incidents</a><a class="action" href="lost-found.html"><b>Lost &amp; Found</b>Register and track found items</a></div><div class="row two"><section class="panel"><h2>Recent Incident Reports</h2>${table(['ID', 'Location', 'Urgency', 'Status'], incidents.map(i => `<tr><td>${esc(i.id)}</td><td>${esc(i.loc)}</td><td>${urgency(i)}</td><td>${recordStatus(i)}</td></tr>`), 'No incident reports.')}</section><section class="panel"><h2>Recent Lost &amp; Found Items</h2>${table(['ID', 'Item', 'Found Where', 'Status'], found.map(i => `<tr><td>${esc(i.id)}</td><td>${esc(i.desc)}</td><td>${esc(i.where)}</td><td>${recordStatus(i)}</td></tr>`), 'No found items recorded.')}</section></div>`;
    $('view').onclick = null;
  }
  function route() {
    const [view, arg] = location.hash.slice(1).split('/');
    if (page === 'found') lostFoundApiView();
    else if (page === 'incidents') incidentApiView();
    else if (page === 'repairs') repairApiView();
    else if (page === 'housekeeping') housekeepingView();
    else if (page === 'hkdash') housekeepingDashboard();
    else if (page === 'lfdash') lostFoundDashboard();
    else if ((view === 'new' || view === 'edit') && ['incidents', 'found', 'repairs'].includes(page)) {
      if (page === 'incidents') incidentForm(); else if (page === 'found') foundForm(arg, view); else repairForm();
    } else if (CONFIG[page]) listView(page);
    else $('view').innerHTML = '<section class="panel"><h2>Page not found</h2></section>';
    badge(); window.scrollTo(0, 0);
  }
  if (!FD || typeof FD.rooms !== 'function' || typeof FD.setRoomStatus !== 'function' || typeof FD.today !== 'function' || typeof FD.addDays !== 'function') {
    $('view').innerHTML = '<section class="panel"><h2>Setup needed</h2><p>FrontDesk room and date functions are missing from frontdesk-data.js.</p></section>';
    return;
  }
  get(); put(); window.addEventListener('hashchange', route); route();
})();
