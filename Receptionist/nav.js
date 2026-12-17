/* nav.js - ISANG header para sa lahat ng front-desk pages.
   Ilagay sa mismong lugar ng header (unang bagay sa <body>):
     <script src="nav.js" data-active="checkin"></script>
   data-active = dashboard | reservations | payments | checkin | checkout | services
   Kapag may babaguhin sa menu (pangalan, order, link, spelling ng brand), dito lang mag-edit.
   Ang itsura ay galing sa oak-nav.css. */
(function () {
  const me = document.currentScript;
  const active = me.dataset.active || '';

  const LINKS = [
    { key: 'dashboard',    label: 'Dashboard',    href: 'reservation-dashboard.html' },
    { key: 'reservations', label: 'Reservations', href: 'search.html' },
    { key: 'payments',     label: 'Payments',     href: 'payment.html' },
    { key: 'checkin',      label: 'Check-In',     href: 'check-in.html' },
    { key: 'checkout',     label: 'Check-Out',    href: 'check-out.html' },
    { key: 'services',     label: 'Services',     href: 'services.html' },
  ];

  const items = LINKS.map((l) =>
    l.disabled
      ? `<span class="oak-nav-disabled" title="Wala pa ang module na ito">${l.label}</span>`
      : `<a href="${l.href}"${l.key === active ? ' aria-current="page"' : ''}>${l.label}</a>`
  ).join('');

  me.insertAdjacentHTML('afterend',
    '<header class="oak-topbar">' +
    '<a class="oak-home" href="dashboard.html" aria-label="Home"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 1 12h3v10h6v-7h4v7h6V12h3z"/></svg></a>' +
    '<a class="oak-brand" href="reservation-dashboard.html"><img src="logo.png" alt=""><span>OAKHAVEN</span></a>' +
    `<nav class="oak-nav" aria-label="Main navigation">${items}</nav>` +
    '<div class="oak-user">Ana R. | Receptionist</div></header>');
  me.remove();
})();
