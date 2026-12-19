# Oakhaven Hotel — Hotel Management System
**Phase 1 Documentation (`v0.1` – `v0.3`)**

A web-based Hotel Management System developed for **Oakhaven Hotel** in fulfillment of the course requirement for *Systems Integration and Architecture*.

- **Prepared By:** Princess Norien C. Bantilan (Assistant Project Lead)

---

## Summary
This documentation covers Phase 1 (`v0.1` – `v0.3`) of the Oakhaven Hotel Management System, establishing the core front-end modules for authentication and receptionist operations alongside a standardized UI theme and repository structure. All 17 Phase 1 test cases passed functionally, while 4 low-severity UI/asset issues and post-`v0.3` form validation enhancements were logged by QA to guide upcoming builds.

---

## Phase 1 Overview (`v0.1` – `v0.3`)
Phase 1 focuses on establishing the repository architecture, user interface design system, and core front-end modules for system authentication and receptionist operations.

### Completed Milestones & Changelog

- **Initial Setup**
  - Initialized repository with `.gitattributes` and `.gitignore`.
- **`v0.1` — Authentication & Branding (`v0.1` – `v0.1.1`)**
  - Built the initial user login interface (`Login/`).
  - Updated hotel branding and title assets to **Oakhaven Hotel** (`v0.1.1`).
- **`v0.2` — Receptionist Workspace & Navigation**
  - Developed the front-desk workspace layout (`Receptionist/`).
  - Connected navigation flow between the Login page and `Dashboard.html`.
- **`v0.3` — UI Polish, Theme System & Branch Merge (Current)**
  - Standardized global colors, typography, and layout rules via `Theme/`, `img/`, and `login.css`.
  - Merged `feature/proj-lead` into `main` (`0721ec0`).

---

## Tech Stack & Media Attribution (Phase 1)
- **Frontend:** HTML5, CSS3, JavaScript
- **Version Control:** Git & GitHub (`main` + feature-branch workflow)
- **Visual Assets Notice:** Images and visual assets used in the project (`img/`) are AI-generated to avoid copyright issues.

---

## Project Directory Structure (`v0.3`)

```text
Hotel-Management-System/
├── Login/          # User authentication views and client-side scripts
├── Receptionist/   # Front-desk dashboard and room management UI
├── Theme/          # Global stylesheets, color variables, and UI theme rules
├── img/            # AI-generated visual assets, logos, and icons for Oakhaven Hotel
├── .gitattributes  # Line-ending and repository text handling rules
├── .gitignore      # Excluded system and local environment files
└── login.css       # Dedicated stylesheet for the authentication interface
```

---

## QA Testing & Bug Report (`v0.3`)

- **Report ID:** `HMS-BR-001`
- **Test Date:** December 4, 2026 (`01:54` – `03:11`)
- **Prepared By:** Rana Shamel S. Arciaga (QA)
- **Build Tested:** `v0.3`
- **Test Environment:** Microsoft Edge v158.0.4370.45 (64-bit), Windows 11 Home (1920 × 1200, 125% scaling), Localhost (`http://localhost/Hotel-Management-System/`)
- **Modules Covered:** Account Management, Front Desk, Guest Management
- **Test Execution Summary:** 17/17 Test Cases Passed (`100%` functional pass rate; 4 low-severity UI/cosmetic issues logged)

### Logged Defects (`v0.3`)

| Bug ID | Module / Page | Issue Description | Severity | Priority | Status | Evidence / Root Cause |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **BUG-001** | Login Page | CSS not loading properly; page renders unstyled | Low | P2 | New | `GET /Login/login.css 404 (Not Found)` — incorrect stylesheet path reference inside `Login/` |
| **BUG-002** | Home Page (Dashboard) | Missing hotel logo image | Low | P1 | New | `logo.png 404 (Not Found)` — broken asset path reference |
| **BUG-003** | Home Page (Dashboard) | Theme toggle icon displays inverted state | Low | P1 | New | Dark mode displays a sun icon; Light mode displays a moon icon |
| **BUG-004** | New Guest Registration | Missing hotel logo image in header | Low | P1 | New | `logo.png 404 (Not Found)` — logo partially missing within the page header |

---

## QA Recommendations & Planned Enhancements (Post-`v0.3`)

The following UI/UX and form validation improvements were proposed by QA for upcoming builds of the **New Guest Registration** module:

- **Guest Profile & Demographics:**
  - **Name Prefixes & Suffixes:** Evaluate and add optional prefix/suffix fields if applicable to hotel standards.
  - **Nationality:** Implement an automated searchable dropdown listing all nationalities.
  - **Date of Birth:** Enforce age validation to prevent registering minors as primary guests.
- **Contact & Address Standardization:**
  - **Email Address:** Add format validation (`user@domain.com`).
  - **Contact Number:** Separate into a **Country Code** dropdown (e.g., `+63 Philippines`, `+1 United States`, `+81 Japan`, `+44 United Kingdom`) and a numeric **Phone Number** text field.
  - **Home Address Cascading Fields:** Structure address inputs in hierarchical order with dependent auto-population:
    1. `Country` (Dropdown)
    2. `Province / State` (Auto-populated from Country)
    3. `City / Municipality` (Auto-populated from Province/State)
    4. `ZIP Code` (Auto-filled or selectable from City/Municipality)
    5. `Street / House No. / Lot / Block` (Manual text input)
- **ID Verification & Uploads:**
  - **ID Type Dropdown:** Support standard IDs (*Passport, Driver's License, PhilSys National ID, UMID, SSS ID, PRC ID, Postal ID, Voter's ID, Senior Citizen ID, PWD ID, Student ID, Other Government-Issued ID*).
  - **ID Number Validation:** Apply a unified validation rule across all ID types (Required; alphanumeric `A-Z`, `0-9`, and hyphens `-`; length between `5` and `25` characters).
  - **ID Image Placeholders:** Provide two dedicated upload/capture slots for the **Front of ID** (primary) and **Back of ID** (optional).
 
 ---
 ## Guest Registration & API Readiness

 The New Guest Registration page now includes optional name prefixes/suffixes, reference-backed nationality/country/calling-code lists, adult-age and contact validation, cascading address fields with manual fallback, the expanded ID-type list, a single ID-number rule, and separate front-required/back-optional ID image controls.

 The form converts its calendar display (`MM / DD / YYYY`) to ISO `YYYY-MM-DD` for stored/API data while Reservation continues to read both the old and ISO date formats. In demo mode, the existing `guests` localStorage key stores metadata only; ID images remain in memory. In API mode, authenticated guest creation stores images in the private Supabase bucket.

 Set `HMS_API_ENABLED = true` in `Receptionist/hms-config.js` to use the Express/Supabase API for guest registration, reservations, payments, check-in/out, transfers, and services; leave it `false` for the local demo. The Supabase migration has not been applied to a live project. API-mode extensions and late-fee checkout are intentionally blocked until their paid workflows are implemented. See [`Receptionist/API-INTEGRATION.md`](Receptionist/API-INTEGRATION.md) for setup, Postman, PayMongo test mode, and validation details.

 ---
 **Notes from the Proj Lead**
 
 Judeah Jamsy N. Maldecir covered our UI design along with its detailed system flow, while Christian Jay Mangcao covered the database part for the three modules, which will be utilized on the next phase of this project.
 Moreover, since the database has not yet been connected, storing and login credentials are still hardcoded; with the receptionist side working for this phase. Further features and modules are still in development,
 and assures that the system will be completed and submitted within the given deadline.

 Therefore, it has been concluded that this project for Phase 1 has been done and tested with minor revisions to be done. The team behind it have all contributed and cooperated to make this project possible.

---
**Oakhaven Hotel & Suites** | 
_"Where timeless comfort takes root"_
