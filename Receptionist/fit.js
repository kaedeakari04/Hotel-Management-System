// Ini-scale ang buong page para tumugma sa 1920x1080 na design sa kahit anong laptop screen
function fitScreen() {
  const z = window.innerWidth > 900
    ? Math.max(0.6, Math.min(window.innerWidth / 1920, window.innerHeight / 1080))
    : 1;
  document.documentElement.style.zoom = z;
  document.documentElement.style.setProperty('--z', z);
}
fitScreen();
window.addEventListener('resize', fitScreen);
