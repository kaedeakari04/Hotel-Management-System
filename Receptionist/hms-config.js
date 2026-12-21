"use strict";

// Enable the Express/Supabase API.
window.HMS_API_ENABLED = true;

// Backend configuration.
const HMS_BACKEND_URL = "http://localhost:3000";

window.HMS_API_BASE_URL =
  `${HMS_BACKEND_URL}/api/v1`;

// Compatibility with existing frontend modules.
window.OAKHAVEN_API_BASE_URL =
  window.HMS_API_BASE_URL;

console.log("Oakhaven API configuration loaded.");