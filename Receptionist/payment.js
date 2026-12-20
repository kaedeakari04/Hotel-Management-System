if (!window.HMSApi?.enabled()) {
// Amenities and Payment pages. Uses helpers from script.js and reservation.js.
// Demo data is kept in localStorage; replace with the database later.
const demo = window.OakhavenReservationDemo;
if (!demo) throw new Error('Reservation demo data is unavailable. Load reservation.js before payment.js.');
const { bookings, guests, TYPES, PLANS, EXTRA_GUEST_FEE, esc, money, round, parseDate, nightsOf, today } = demo;
const SERVICES = [
  { id: 'spa', name: 'Spa Massage', info: 'Wellness | 9AM - 9PM', price: 1200, img: '../img/spa.jpg' },
  { id: 'bed', name: 'Extra Bed', info: 'Room | 9AM - 9PM', price: 800, img: '../img/bed.jpg' },
  { id: 'breakfast', name: 'Breakfast', info: 'Dining | 6AM - 10AM', price: 450, img: '../img/breakfast.jpg' },
  { id: 'snack', name: 'Snack Pack', info: 'Dining | 6AM - 12AM', price: 150, img: '../img/snack.jpg' },
  { id: 'event', name: 'Event Area', info: 'Venue | 9AM - 9PM', price: 5000, img: '../img/event.jpg' },
  { id: 'laundry', name: 'Laundry', info: 'Room | 9AM - 9PM', price: 300, img: '../img/laundry.jpg' },
];
const MAX_QTY = 20;

const query = new URLSearchParams(location.search);
const ref = query.get('ref');
const isFrontDeskPayment = query.get('source') === 'frontdesk';
const storedBooking = isFrontDeskPayment ? null : bookings().find((b) => b.ref === ref);
const frontDeskReservation = isFrontDeskPayment && ref
  ? window.FrontDesk?.getReservation(ref)
  : null;
const frontDeskBooking = (reservation) => {
  const type = {
    'Executive Club': 'exec',
    '1-BR Suite': 'one',
    '2-BR Suite': 'two',
  }[reservation.type];
  const charge = reservation.charges?.find((item) => item.kind === 'booking');
  if (!type || !charge) throw new Error(`Reservation ${reservation.id} is missing payment details.`);
  const displayDate = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) throw new Error(`Reservation ${reservation.id} has an invalid stay date.`);
    return `${match[2]} / ${match[3]} / ${match[1]}`;
  };
  return {
    ref: reservation.id,
    guest: reservation.guest,
    guestId: reservation.guestId,
    type,
    room: reservation.room,
    in: displayDate(reservation.arrive),
    out: displayDate(reservation.depart),
    adults: 1,
    under6: 0,
    age6up: 0,
    extra: 0,
    plan: 'Dream Vacation',
    roomTotal: charge.amount,
    total: charge.amount,
    status: reservation.paid ? 'Paid' : 'Pending',
    services: {},
    method: charge.method,
    receipt: charge.receipt,
  };
};
const booking = storedBooking || (frontDeskReservation ? frontDeskBooking(frontDeskReservation) : null);
const peso = (n) => (n < 0 ? '-₱' : '₱') + money(Math.abs(n));
const row = (label, value, cls = '') => `<div class="line ${cls}"><span>${label}</span><span>${value}</span></div>`;
const chosen = () => SERVICES.filter((s) => booking.services?.[s.id]).map((s) => ({ ...s, qty: booking.services[s.id], amount: s.price * booking.services[s.id] }));
const roomTotal = () => booking.roomTotal ?? booking.total;
const update = (changes) => {
  Object.assign(booking, changes);
  if (!frontDeskReservation) {
    localStorage.setItem('bookings', JSON.stringify(bookings().map((b) => (b.ref === booking.ref ? booking : b))));
  }
};

// ----- Amenities & Services -----
if ($('picked')) {
  if (!booking || booking.status !== 'Pending') {
    location.replace('reservation-dashboard.html');
  } else {
    const draw = () => {
      $('items').innerHTML = SERVICES.map((s) => `<div class="item"><div class="pic" style="background-image:url('${s.img}')"></div><b>${s.name}</b><span>${s.info}</span><div class="qty"><strong>₱${s.price.toLocaleString('en-PH')}</strong><span><button data-id="${s.id}" data-step="-1" aria-label="Less ${s.name}">−</button><em>${booking.services?.[s.id] || 0}</em><button class="plus" data-id="${s.id}" data-step="1" aria-label="More ${s.name}">+</button></span></div><small>Available</small></div>`).join('');
      const list = chosen();
      const sub = list.reduce((sum, s) => sum + s.amount, 0);
      $('picked').innerHTML = `<p class="who"><b>${esc(booking.guest)} | Room ${booking.room}</b><br>${booking.in} - ${booking.out}</p>`
        + `<table><thead><tr><th>Service</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${list.map((s) => `<tr><td>${s.name}</td><td>${s.qty}</td><td>${peso(s.amount)}</td></tr>`).join('') || '<tr><td colspan="3">No service selected.</td></tr>'}</tbody></table>`
        + `<div class="sums">${row('Service subtotal', `<b>${peso(sub)}</b>`)}${row('Reservation total', peso(roomTotal()))}</div>` + row('New Total', peso(round(roomTotal() + sub)), 'total');
    };
    $('items').addEventListener('click', (e) => {
      const { id, step } = e.target.dataset;
      if (!id) return;
      const services = { ...booking.services };
      services[id] = Math.min(MAX_QTY, Math.max(0, (services[id] || 0) + Number(step)));
      const extra = SERVICES.reduce((sum, s) => sum + s.price * (services[s.id] || 0), 0);
      update({ services, roomTotal: roomTotal(), total: round(roomTotal() + extra) });
      draw();
    });
    // Going back removes the pending booking so saving again does not create a duplicate
    $('backRsv').addEventListener('click', () => {
      localStorage.setItem('bookings', JSON.stringify(bookings().filter((b) => b.ref !== booking.ref)));
      location.href = 'reservation.html?' + new URLSearchParams({ guest: booking.guestId, type: booking.type, in: booking.in, out: booking.out, adults: booking.adults, young: booking.under6, older: booking.age6up, extra: booking.extra, plan: booking.plan });
    });
    $('toPay').addEventListener('click', () => { location.href = 'payment.html?ref=' + encodeURIComponent(booking.ref); });
    draw();
  }
}

// ----- Payment -----
if ($('pay')) {
  if (!booking) {
    $('unpaid').hidden = false;
    const frontDeskBookings = (window.FrontDesk?.unpaidReservations() || []).map(frontDeskBooking);
    const unpaid = new Map(frontDeskBookings.map((item) => [item.ref, { ...item, paymentSource: 'frontdesk' }]));
    bookings().filter((item) => item.status === 'Pending').forEach((item) => {
      if (!unpaid.has(item.ref)) unpaid.set(item.ref, item);
    });
    $('unpaidList').innerHTML = [...unpaid.values()].map((b) => {
      const params = new URLSearchParams({ ref: b.ref });
      if (b.paymentSource === 'frontdesk') params.set('source', 'frontdesk');
      return `<a class="line" href="payment.html?${params}"><span>${esc(b.ref)} | ${esc(b.guest)} | Room ${esc(b.room)}</span><span>${peso(b.total)}</span></a>`;
    }).join('') || '<p>No unpaid reservations.</p>';
  } else {
    $('pay').hidden = false;
    let method = 'Cash', clock;
    const type = TYPES.find((t) => t.id === booking.type);
    const nights = nightsOf(parseDate(booking.in), parseDate(booking.out));
    // Same computation as the Create Reservation page
    const rate = round(type.from * PLANS[booking.plan]);
    const room = round(rate * nights);
    const loyalty = round(room * (guests().find((g) => g.id === booking.guestId)?.loyalty || 0));
    const extra = round(booking.extra * EXTRA_GUEST_FEE * nights);
    const net = round(room - loyalty + extra);
    const service = round(net * 0.10);
    const vat = round((net + service) * 0.12);
    const list = chosen();

    $('billTitle').textContent = `BILL : ${booking.ref} (${booking.guest.toUpperCase()})`;
    $('items').innerHTML = row(`${type.name}, ${nights} night${nights > 1 ? 's' : ''}`, peso(roomTotal()))
      + list.map((s) => row(`${s.name} x${s.qty}`, peso(s.amount))).join('');

    const receipt = () => {
      const paid = !!booking.receipt;
      $('due').innerHTML = row('Total due', peso(paid ? 0 : booking.total), 'total') + row('Paid so far', peso(paid ? booking.total : 0));
      if (!paid) return;
      $('status').textContent = 'Paid';
      $('status').className = 'pill available';
      const head = '<div class="line sub"><span>Description</span><span>Amount</span></div>';
      $('receipt').innerHTML = `<h2>Receipt No. ${booking.receipt}<small>${booking.paidAt || ''}</small></h2>`
        + row('Reservation No. :', `<b>${esc(booking.ref)}</b>`) + row('Guest Name:', `<b>${esc(booking.guest)}</b>`) + row('Room Type:', type.name) + row('Room', booking.room) + row('Duration', `${nights} Night${nights > 1 ? 's' : ''}`) + row('Mode of Payment', booking.method)
        + (booking.scId ? row('Senior/PWD ID', esc(booking.scId)) : '')
        + '<h3>ITEMIZED CHARGES</h3>' + head
        + row(`Room (${peso(rate)} × ${nights})`, peso(room)) + row('Loyalty Discount', peso(-loyalty)) + row('Extra Guest', peso(extra))
        + list.map((s) => row(`${s.name} × ${s.qty}`, peso(s.amount))).join('')
        + row('Net Amount', peso(round(net + list.reduce((sum, s) => sum + s.amount, 0))))
        + '<h3>ROOM TAX AND SERVICE BREAKDOWN</h3>' + head
        + row('Service Charge (10%)', peso(service)) + row('VAT (12%)', peso(vat))
        + row('Total', peso(booking.total), 'total');
      $('after').hidden = false;
      clearInterval(clock);
      document.querySelectorAll('#methods button, #cash, #later, #link, #retry, #simulate, #scId').forEach((el) => { el.disabled = true; });
    };

    const pay = () => {
      if (frontDeskReservation) {
        const result = window.FrontDesk.payReservation(booking.ref, method);
        if (!result.ok) return toast(result.error);
        update({
          status: 'Paid',
          method,
          scId: $('scId').value.trim(),
          receipt: result.receipt,
          paidAt: new Date().toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }),
        });
        receipt();
        toast('Payment recorded.');
        return;
      }
      const number = 231 + bookings().filter((b) => b.receipt).length;
      update({ status: 'Paid', method, scId: $('scId').value.trim(), receipt: 'R-' + String(number).padStart(6, '0'), paidAt: new Date().toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }) });
      receipt();
      toast('Payment recorded.');
    };
    const startTimer = () => {
      clearInterval(clock);
      const end = Date.now() + 30 * 60000;
      const tick = () => {
        const left = Math.max(0, Math.round((end - Date.now()) / 1000));
        $('timer').textContent = left ? `Valid ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Link expired. Press Retry.';
        $('simulate').disabled = !left;
        $('simulate').hidden = !left;
        $('retry').disabled = false;
        if (!left) clearInterval(clock);
      };
      tick();
      clock = setInterval(tick, 1000);
    };

    const setMethod = (name) => {
      method = name;
      clearInterval(clock);
      $('timer').textContent = 'Valid 30:00';
      $('methods').querySelectorAll('button').forEach((b) => b.classList.toggle('btn-dark', b.dataset.method === name));
      $('cash').disabled = name !== 'Cash';
      $('link').disabled = name === 'Cash';
      $('retry').disabled = true;
      $('simulate').hidden = true;
    };
    $('methods').addEventListener('click', (e) => { if (e.target.dataset.method) setMethod(e.target.dataset.method); });
    setMethod('Cash');
    $('cash').addEventListener('click', pay);
    $('simulate').addEventListener('click', pay);
    $('link').addEventListener('click', startTimer);
    $('retry').addEventListener('click', startTimer);
    $('later').addEventListener('click', () => { location.href = 'reservation-dashboard.html'; });
    document.querySelectorAll('[data-print]').forEach((b) => b.addEventListener('click', () => window.print()));
    $('checkin').addEventListener('click', () => {
      if (+parseDate(booking.in) !== +today) return toast(`Check-in is on ${booking.in}.`);
      if (frontDeskReservation) {
        const result = window.FrontDesk.checkIn(booking.ref);
        if (!result.ok) return toast(result.error);
        location.href = 'reservation-dashboard.html';
        return;
      }
      update({ status: 'Checked-in' });
      location.href = 'reservation-dashboard.html';
    });
    receipt();
  }
}
}
