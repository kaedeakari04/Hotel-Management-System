/* nav.js - Shared Oakhaven navigation */

(function () {
  "use strict";

  const me = document.currentScript;

  const active = me.dataset.active || "";
  const menu = me.dataset.menu || "frontdesk";
  const title = me.dataset.title || "";
  const back = me.dataset.back || "";

  const MENUS = {
    frontdesk: {
      home: "dashboard.html",
      brand: "reservation-dashboard.html",
      user: "Ana R. | Receptionist",

      links: [
        {
          key: "dashboard",
          label: "Dashboard",
          href: "reservation-dashboard.html"
        },
        {
          key: "reservations",
          label: "Reservations",
          href: "search.html"
        },
        {
          key: "payments",
          label: "Payments",
          href: "payment.html"
        },
        {
          key: "checkin",
          label: "Check-In",
          href: "check-in.html"
        },
        {
          key: "checkout",
          label: "Check-Out",
          href: "check-out.html"
        },
        {
          key: "services",
          label: "Services",
          href: "services.html"
        }
      ]
    },

    housekeeping: {
      home: "dashboard.html",
      brand: "housekeeping-dashboard.html",
      user: "Ana R. | Receptionist",

      links: [
        {
          key: "hkdash",
          label: "Dashboard",
          href: "housekeeping-dashboard.html"
        },
        {
          key: "cleaning",
          label: "Cleaning Status",
          href: "housekeeping.html"
        },
        {
          key: "repairs",
          label: "Repair Requests",
          href: "repairs.html"
        }
      ]
    },

    lostfound: {
      home: "dashboard.html",
      brand: "lost-found-dashboard.html",
      user: "Ana R. | Receptionist",

      links: [
        {
          key: "lfdash",
          label: "Dashboard",
          href: "lost-found-dashboard.html"
        },
        {
          key: "incidents",
          label: "Incident Reports",
          href: "incidents.html"
        },
        {
          key: "found",
          label: "Lost &amp; Found",
          href: "lost-found.html"
        }
      ]
    }
  };

  const m = MENUS[menu] || MENUS.frontdesk;

  const items = m.links.map((link) => {
    if (link.disabled) {
      return `
        <span
          class="oak-nav-disabled"
          title="This module is not yet available"
        >
          ${link.label}
        </span>
      `;
    }

    return `
      <a
        href="${link.href}"
        ${link.key === active ? 'aria-current="page"' : ""}
      >
        ${link.label}
      </a>
    `;
  }).join("");

  me.insertAdjacentHTML(
    "afterend",

    '<header class="oak-topbar">' +

      `<a
        class="oak-home"
        href="${m.home}"
        aria-label="Home"
      >
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12 2 1 12h3v10h6v-7h4v7h6V12h3z"/>
        </svg>
      </a>` +

      `<a class="oak-brand" href="${m.brand}">
        <img src="logo.png" alt="">
        <span>OAKHAVEN</span>
      </a>` +

      (
        title
          ? `<h1 class="oak-title">${title}</h1>` +
            (
              back
                ? `<a class="oak-back" href="${back}">Back</a>`
                : ""
            )

          : `<nav
              class="oak-nav"
              aria-label="Main navigation"
            >
              ${items}
            </nav>

            <div class="oak-user">
              ${m.user}
            </div>`
      ) +

    "</header>"
  );

  me.remove();
})();