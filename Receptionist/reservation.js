if (window.HMSApi?.enabled()) {
  window.HMSRemote.dispatch().catch((error) => {
    console.error(error);
    window.toast(error.message || "Unable to load reservation data.");
  });
} else {
// Room Reservation module. Uses $ and toast() from script.js.
// Sample data: rates, extra-guest fee and room numbers. Change them here (move to a database later).
const EXTRA_GUEST_FEE = 0; // per extra guest per night; TBA
const TYPES = [
  { id: 'exec', name: 'Executive Club Signature Room', max: 3, from: 5851.62, rooms: [101,102,103,104,105,201,202,203,204,205] },
  { id: 'one', name: 'One Bedroom Signature Suite', max: 4, from: 9632.85, rooms: [301,302,303,304,305] },
  { id: 'two', name: 'Two Bedroom Signature Suite', max: 6, from: 13233.80, rooms: [401,402,403,404,405] },
];
const PLANS = { "Tonight's Special": 1, 'Dream Vacation': 6499.90 / 5851.62, 'Web rate': 1.15 };
const OUT_OF_SERVICE = [105, 301, 405];
const DEMO_GUESTS = [
  { id: 'D1', name: 'Jake Sim', phone: '0910 090 6767', email: 'jakey@gmail.com', loyalty: 0.10 },
  { id: 'D2', name: 'Jake Vargas', phone: '0912 345 6789', email: 'jakevar@gmail.com', loyalty: 0 },
  { id: 'D3', name: 'Jake Mendoza', phone: '0998 765 4321', email: 'medozjake@gmail.com', loyalty: 0.10 },
];

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const bookings = () => read('bookings');
const guests = () => [...read('guests').map((g) => ({ id: g.id, name: `${g.firstName} ${g.lastName}`, phone: g.phone, email: g.guestEmail, birthDate: g.birthDate, loyalty: 0 })), ...DEMO_GUESTS];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// Dates use the datepicker format: MM / DD / YYYY
const parseDate = (s) => {
  const value = String(s ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const legacy = /^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})$/.exec(value);
  const year = iso ? Number(iso[1]) : legacy ? Number(legacy[3]) : 0;
  const month = iso ? Number(iso[2]) : legacy ? Number(legacy[1]) : 0;
  const day = iso ? Number(iso[3]) : legacy ? Number(legacy[2]) : 0;
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
};
const fmtDate = (d) => [d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).concat(d.getFullYear()).join(' / ');
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const today = addDays(new Date(), 0);
const nightsOf = (a, b) => (a && b ? Math.round((b - a) / 864e5) : 0);
const dateError = (a, b) => {
  const n = nightsOf(a, b);
  if (!a || !b) return 'Choose the check-in and check-out dates.';
  if (a < today) return 'Check-in cannot be in the past.';
  if (n < 1 || n > 30) return 'A stay must be 1 to 30 nights.';
  return a > addDays(today, 365) ? 'Bookings are accepted up to 12 months ahead.' : '';
};

window.OakhavenReservationDemo = Object.freeze({
  bookings,
  guests,
  TYPES,
  PLANS,
  EXTRA_GUEST_FEE,
  esc,
  money,
  round,
  parseDate,
  nightsOf,
  today,
});

const bookingOn = (room, a, b) => bookings().find((x) => x.room === room && parseDate(x.in) < b && a < parseDate(x.out));
const freeRooms = (t, a, b) => t.rooms.filter((r) => !OUT_OF_SERVICE.includes(r) && !bookingOn(r, a, b));
const stateOn = (room, a, b) => {
  if (OUT_OF_SERVICE.includes(room)) return 'out';
  const x = bookingOn(room, a, b);
  return !x ? 'available' : x.status === 'Checked-in' ? 'occupied' : 'reserved';
};

// Automatic suggestion: the smallest room type that fits everyone and still has a free room
const suggest = (people, a, b) => TYPES.filter((t) => t.max >= people && freeRooms(t, a, b).length).sort((x, y) => x.max - y.max)[0];
const suggestText = (people, s) => s
  ? `Suggested for ${people} guest${people > 1 ? 's' : ''}: <b>${s.name}</b> (up to ${s.max})`
  : people > 6 ? `No single room fits ${people} guests (maximum 6). Book two or more rooms.` : `No room for ${people} guests is free on these dates.`;

// ----- Shared stay form -----
const LIMITS = { adults: ['Adults', 1, 6], young: ['Children under 6', 0, 5], older: ['Children 6 and above', 0, 5], extra: ['Extra guest', 0, 5] };
const num = (id) => Number($(id)?.value) || 0;
// Returns the first wrong guest count and highlights the field
const countError = () => Object.entries(LIMITS).reduce((error, [id, [label, min, max]]) => {
  const el = $(id);
  if (!el) return error;
  const n = Number(el.value);
  const bad = el.validity.badInput || !Number.isInteger(n) || n < min || n > max;
  el.setAttribute('aria-invalid', bad);
  return error || (bad ? `${label}: enter a whole number from ${min} to ${max}.` : '');
}, '');
const stay = () => {
  const a = parseDate($('in').value), b = parseDate($('out').value);
  const adults = num('adults'), young = num('young'), older = num('older'), extra = num('extra');
  return { a, b, adults, young, older, extra, people: adults + young + older + extra, nights: nightsOf(a, b), error: dateError(a, b) || countError() };
};
function setupStay(onChange) {
  const q = new URLSearchParams(location.search);
  const defaults = { in: fmtDate(today), out: fmtDate(addDays(today, 2)), adults: 2, young: 0, older: 0 };
  Object.entries(defaults).forEach(([k, v]) => { $(k).value = q.get(k) ?? v; });
  $('stay').addEventListener('input', onChange);
  $('stay').addEventListener('change', onChange);
  $('stay').addEventListener('submit', (e) => { e.preventDefault(); onChange(); });
  // The datepicker fills the input without firing an event
  let last = '';
  document.addEventListener('click', () => setTimeout(() => { const now = $('in').value + $('out').value; if (now !== last) { last = now; onChange(); } }));
}

// ----- Search Rooms & Availability -----
if ($('results')) {
  const DAYS = 30;
  let picked = null, room = null, anchor = null, start = today;
  $('typeFilter').insertAdjacentHTML('beforeend', TYPES.map((t) => `<option value="${t.id}">${t.name}</option>`).join(''));
  const draw = () => {
    const s = stay();
    const best = s.error ? null : suggest(s.people, s.a, s.b);
    const only = $('typeFilter').value;
    const shown = TYPES.filter((t) => !only || t.id === only);
    $('tip').innerHTML = s.error || suggestText(s.people, best);
    $('results').innerHTML = shown.map((t) => {
      const left = s.error ? 0 : freeRooms(t, s.a, s.b).length;
      const ok = left && t.max >= s.people;
      return `<tr data-type="${t.id}" class="${(picked || best?.id) === t.id && ok ? 'picked' : ''}"><td><b>${t.name}</b>${best === t ? '<span class="badge">Suggested</span>' : ''}</td><td>${t.max}</td><td>${left}</td><td>${money(t.from)}</td><td><button type="button" class="btn btn-dark" data-id="${t.id}" ${ok ? '' : 'disabled'}>Select</button></td></tr>`;
    }).join('');
    // The calendar keeps its position and only moves when the chosen stay is outside it
    if (s.a && s.a >= today && (s.a < start || s.a >= addDays(start, DAYS))) start = s.a;
    const days = Array.from({ length: DAYS }, (_, i) => addDays(start, i));
    const chosen = (d) => s.a && s.b && d >= s.a && d < s.b;
    $('cal').style.gridTemplateColumns = `90px repeat(${DAYS}, 106px)`;
    $('cal').innerHTML = '<b>Room</b>' + days.map((d, i) => `<button type="button" class="day ${chosen(d) ? 'sel' : ''}" data-d="${i}">${d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}</button>`).join('')
      + shown.flatMap((t) => t.rooms).map((r) => `<b>${r}</b>` + days.map((d, i) => {
        const state = stateOn(r, d, addDays(d, 1));
        const mine = chosen(d) && (!room || room === r);
        return `<button type="button" class="${state} ${mine ? 'sel' : ''}" data-d="${i}" data-r="${r}" aria-label="Room ${r}, ${fmtDate(d)}: ${state}" title="Room ${r}, ${fmtDate(d)}: ${state}"></button>`;
      }).join('')).join('');
  };
  setupStay(draw);
  $('typeFilter').addEventListener('change', () => { picked = $('typeFilter').value || null; room = null; draw(); });
  $('cal').addEventListener('click', (e) => {
    const cell = e.target.closest('[data-d]');
    if (!cell) return;
    const day = addDays(start, Number(cell.dataset.d));
    const r = Number(cell.dataset.r) || null;
    const second = anchor && day > anchor && nightsOf(anchor, day) <= 30;
    // The check-out day itself does not need to be free
    const from = second ? anchor : day, to = second ? day : addDays(day, 1);
    if (r && stateOn(r, from, to) !== 'available') return toast(`Room ${r} is not available on those dates.`);
    anchor = second ? null : day;
    room = r;
    if (r) picked = TYPES.find((t) => t.rooms.includes(r)).id;
    $('in').value = fmtDate(from);
    $('out').value = fmtDate(to);
    draw();
  });
  // Clicking a room type shows only that type in the calendar
  $('results').addEventListener('click', (e) => {
    const id = e.target.closest('button')?.dataset.id;
    if (!id) {
      const type = e.target.closest('[data-type]')?.dataset.type;
      if (type) { $('typeFilter').value = picked = type; room = null; draw(); }
      return;
    }
    const q = new URLSearchParams({ type: id });
    ['in', 'out', 'adults', 'young', 'older'].forEach((k) => q.set(k, $(k).value));
    if (room && TYPES.find((t) => t.id === id).rooms.includes(room)) q.set('room', room);
    location.href = 'reservation.html?' + q;
  });
  $('clear').addEventListener('click', () => { location.href = 'search.html'; });
  draw();
}

// ----- Create Reservation / Walk-in -----
if ($('bill')) {
  const q = new URLSearchParams(location.search);
  let guest = guests().find((g) => g.id === q.get('guest')) || null;
  let chosen = q.get('type'), plan = q.get('plan') || 'Dream Vacation', current = null;
  $('extra').value = q.get('extra') ?? 0;

  const drawGuests = () => {
    const term = $('guestSearch').value.trim().toLowerCase();
    const list = guests().filter((g) => `${g.name} ${g.phone} ${g.email}`.toLowerCase().includes(term)).slice(0, 4);
    $('guestList').innerHTML = list.map((g) => `<button type="button" class="card ${guest?.id === g.id ? 'picked' : ''}" data-guest="${esc(g.id)}"><b>${esc(g.name)}</b>${esc(g.phone)} | ${esc(g.email)}${g.loyalty ? `<br>Loyalty: ${g.loyalty * 100}% on room charge` : ''}</button>`).join('') || '<p>No guest found. Register a new guest.</p>';
  };

  const draw = () => {
    const s = stay();
    const best = s.error ? null : suggest(s.people, s.a, s.b);
    const fits = (t) => !s.error && t.max >= s.people && freeRooms(t, s.a, s.b).length > 0;
    // Keep the receptionist's choice while it still fits, else use the suggestion
    const type = TYPES.find((t) => t.id === chosen && fits(t)) || best;
    $('tip').innerHTML = s.error || suggestText(s.people, best);
    $('tip').hidden = !s.error && !!best; // shown only when something needs attention
    $('types').innerHTML = TYPES.map((t) => `<button type="button" class="card type ${type === t ? 'picked' : ''}" data-type="${t.id}" ${fits(t) ? '' : 'disabled'}><span><b>${t.name}</b>Rooms left: ${s.error ? 0 : freeRooms(t, s.a, s.b).length} </span><i>from ₱${money(t.from)}</i></button>`).join('');
    $('plans').innerHTML = Object.keys(PLANS).map((p) => `<button type="button" class="btn ${p === plan ? 'btn-dark' : ''}" data-plan="${p}">${p}</button>`).join('');

    const rooms = type ? freeRooms(type, s.a, s.b) : [];
    const keep = Number($('room').value || q.get('room'));
    $('room').innerHTML = rooms.map((r) => `<option ${r === keep ? 'selected' : ''}>${r}</option>`).join('');

    const rate = type ? round(type.from * PLANS[plan]) : 0;
    const nights = type ? s.nights : 0;
    const room = round(rate * nights);
    $('yes').disabled = $('no').disabled = !type;
    const loyalty = round(room * (guest?.loyalty || 0));
    const extra = type ? round(s.extra * EXTRA_GUEST_FEE * nights) : 0; // never discounted
    const net = round(room - loyalty + extra);
    const service = round(net * 0.10);
    const vat = round((net + service) * 0.12);
    const total = round(net + service + vat);
    const line = (l, v, c = '') => `<div class="${c}"><span>${l}</span><span>${v}</span></div>`;
    $('bill').innerHTML = line(`Room ${money(rate)} x ${nights}`, '₱' + money(room))
      + line(`Loyalty ${(guest?.loyalty || 0) * 100}%`, '-₱' + money(loyalty))
      + line('Extra guest', '₱' + money(extra))
      + line('Children under 6', s.young ? `${s.young} × Free` : '0')
      + line('Net amount', '₱' + money(net))
      + line('Service 10%', '₱' + money(service))
      + line('VAT 12%', '₱' + money(vat))
      + line('Total', '₱' + money(total), 'total');
    current = { s, type, total };
  };

  const save = (withServices) => {
    const wanted = Number($('room').value);
    draw();
    const { s, type, total } = current;
    const error = !guest ? 'Select or register a guest first.' : s.error || (!type ? 'No room fits this booking.' : '');
    if (error) return toast(error);
    if (Number($('room').value) !== wanted) return toast(`Room ${wanted} is no longer free. Check the new assigned room.`);
    if (guest.birthDate && parseDate(guest.birthDate) > new Date(today.getFullYear() - 18, today.getMonth(), today.getDate())) return toast('The booking guest must be at least 18 years old.');
    const overlap = bookings().find((b) => b.guestId === guest.id && parseDate(b.in) < s.b && s.a < parseDate(b.out));
    if (overlap && !confirm(`${guest.name} already has ${overlap.ref} on these dates. Book another room?`)) return;
    const all = bookings();
    const booking = { ref: 'RSV-' + (1052 + all.length), guest: guest.name, guestId: guest.id, type: type.id, room: Number($('room').value), in: $('in').value, out: $('out').value, adults: s.adults, under6: s.young, age6up: s.older, extra: s.extra, plan, total, status: 'Pending' };
    try { localStorage.setItem('bookings', JSON.stringify([...all, booking])); }
    catch { return toast('The reservation could not be saved. Check the browser storage.'); }
    $('yes').disabled = $('no').disabled = true;
    toast(`${booking.ref} saved as Pending.`);
    setTimeout(() => { location.href = (withServices ? 'amenities' : 'payment') + '.html?ref=' + booking.ref; }, 1200);
  };

  setupStay(draw);
  $('guestSearch').addEventListener('input', drawGuests);
  $('guestList').addEventListener('click', (e) => {
    const id = e.target.closest('[data-guest]')?.dataset.guest;
    if (id) { guest = guests().find((g) => g.id === id); drawGuests(); draw(); }
  });
  $('types').addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) { chosen = b.dataset.type; draw(); } });
  $('plans').addEventListener('click', (e) => { if (e.target.dataset.plan) { plan = e.target.dataset.plan; draw(); } });
  $('yes').addEventListener('click', () => save(true));
  $('no').addEventListener('click', () => save(false));
  $('clear').addEventListener('click', () => { location.href = 'reservation.html'; });
  drawGuests();
  draw();
}

// ----- Front Desk Dashboard -----
if ($('arrivals')) {
  const all = bookings(), rooms = TYPES.flatMap((t) => t.rooms), tomorrow = addDays(today, 1);
  const states = rooms.map((r) => stateOn(r, today, tomorrow));
  const count = (s) => states.filter((x) => x === s).length;
  const arrive = all.filter((b) => +parseDate(b.in) === +today);
  const leave = all.filter((b) => +parseDate(b.out) === +today);
  const stat = (label, n, note) => `<div class="stat">${label}<b>${n}</b>${note}</div>`;
  $('stats').innerHTML = stat('Available Rooms for Today', count('available'), `of ${rooms.length}`)
    + stat('Occupied', count('occupied'), `${Math.round(count('occupied') / rooms.length * 100)}%`)
    + stat('Arrivals today', arrive.length, `${arrive.filter((b) => !b.receipt).length} unpaid`)
    + stat('Departures today', leave.length, `${leave.filter((b) => !b.receipt).length} with balance`);
  const empty = '<tr><td colspan="4">None today.</td></tr>';
  $('arrivals').innerHTML = arrive.map((b) => `<tr><td>${esc(b.ref)}</td><td>${esc(b.guest)}</td><td>${TYPES.find((t) => t.id === b.type).name}</td><td><span class="pill ${b.status === 'Pending' ? 'pending' : 'available'}">${esc(b.status)}</span></td></tr>`).join('') || empty;
  $('departures').innerHTML = leave.map((b) => `<tr><td>${esc(b.guest)}</td><td>${b.room}</td><td>${money(b.receipt ? 0 : b.total)}</td><td><span class="pill ${b.receipt ? 'available' : 'pending'}">${b.receipt ? 'Settled' : 'Open'}</span></td></tr>`).join('') || empty;
  $('board').innerHTML = rooms.map((r, i) => `<span class="${states[i]}">${r}</span>`).join('');
}
}

