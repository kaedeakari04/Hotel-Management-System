//shared folder: use this for the light and dark theme toggle
(() => {
  "use strict";

  const KEY  = "theme";
  const root = document.documentElement;

  const read  = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const write = (v) => { try { localStorage.setItem(KEY, v); } catch {  } };
  const valid = (v) => v === "light" || v === "dark";
  const systemTheme = () =>
    window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

  function apply(theme) {
    root.dataset.theme = theme;                       
    const btn = document.getElementById("theme-btn");
    if (btn) {
      btn.setAttribute("aria-label",
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    }
  }

  function toggle() {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    apply(next);
    write(next);
  }

  const ICONS =
    '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>' +
    '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

  function setupButton() {
    let btn = document.getElementById("theme-btn");   
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "theme-btn";
      btn.type = "button";
      btn.className = "theme-toggle";
      btn.innerHTML = ICONS;
      document.body.append(btn);
    }
    btn.addEventListener("click", toggle);
    apply(root.dataset.theme);                       
  }

  const saved = read();
  apply(valid(saved) ? saved : systemTheme());

  document.addEventListener("DOMContentLoaded", setupButton);

  window.addEventListener("storage", (e) => {
    if (e.key === KEY && valid(e.newValue)) apply(e.newValue);
  });
})();