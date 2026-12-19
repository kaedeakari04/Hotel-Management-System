window.HMS_API_ENABLED = false;
window.HMS_API_BASE_URL =
  window.HMS_API_BASE_URL ||
  (window.location.protocol === "file:"
    ? "http://localhost:3000/api/v1"
    : `${window.location.protocol}//${window.location.hostname}:3000/api/v1`);
window.OAKHAVEN_API_BASE_URL = window.HMS_API_BASE_URL;
