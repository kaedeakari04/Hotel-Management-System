"use strict";
const els = {
  form:     document.getElementById("f"),
  email:    document.getElementById("email"),
  password: document.getElementById("pw"),
  toggle:   document.getElementById("t"),
  button:   document.getElementById("go"),
  message:  document.getElementById("msg"),
};

const TEXT = {
  signIn:       "Sign in",
  signingIn:    "Signing in…",
  show:         "Show",
  hide:         "Hide",
  showLabel:    "Show password",
  hideLabel:    "Hide password",
  badEmail:     "Enter a valid email address.",
  noPassword:   "Enter your password.",
  badLogin:     "Email or password is incorrect.",
  unknownRole:  "This account has no access. Ask the admin.",
};

const ROLE_HOME = {
  admin:        null,   
  receptionist: "../Receptionist/dashboard.html",
};

//for demo --to delete once db is done
const DEMO_ACCOUNTS = {
  "admin@hotel.test":     "admin",
  "reception@hotel.test": "receptionist",
};
const DEMO_PASSWORD = "demo1234";


function say(text, type = "") {
  els.message.textContent = text;
  els.message.className = type;   
}

function setLoading(isLoading) {
  els.button.disabled = isLoading;
  els.button.textContent = isLoading ? TEXT.signingIn : TEXT.signIn;
}

function validate(email, password) {
  if (!/^\S+@\S+\.\S+$/.test(email)) return TEXT.badEmail;
  if (!password)                      return TEXT.noPassword;
  return "";                           
}

function togglePassword() {
  const willShow = els.password.type === "password";
  els.password.type = willShow ? "text" : "password";
  els.toggle.textContent = willShow ? TEXT.hide : TEXT.show;
  els.toggle.setAttribute("aria-label", willShow ? TEXT.hideLabel : TEXT.showLabel);
}

async function authenticate(email, password) {
  if (window.HMSApi?.enabled()) {
    const session = await window.HMSApi.session.signIn(email, password);
    return { role: session.role };
  }
  await new Promise((resolve) => setTimeout(resolve, 600)); 
  const role = DEMO_ACCOUNTS[email];
  if (role && password === DEMO_PASSWORD) return { role };
  throw new Error("bad login");
}

async function handleSubmit(event) {
  event.preventDefault();

  const email    = els.email.value.trim().toLowerCase();
  const password = els.password.value;

  const locked = Number(localStorage.getItem('lockedUntil')) - Date.now();
  if (locked > 0) return say(`Too many attempts. Try again in ${Math.ceil(locked / 60000)} minute(s).`, "err");
  const problem = validate(email, password);
  if (problem) return say(problem, "err");

  setLoading(true);
  say("");

  try {
    const { role } = await authenticate(email, password);
    const home = ROLE_HOME[role];

    if (!home) {                        
      setLoading(false);
      return say(TEXT.unknownRole, "err");
    }

    sessionStorage.setItem("role", role);
    localStorage.removeItem("fails");
    say(`Signed in as ${role}. Redirecting…`, "ok");
    window.location.href = home;

  } catch (error) {
    setLoading(false);
    const isApiError = error instanceof window.HMSApi?.ApiError;
    say(
      isApiError && error.code === "staff_not_provisioned"
        ? error.message
        : isApiError && error.status >= 500
          ? "Sign-in service is temporarily unavailable. Try again later."
          : TEXT.badLogin,
      "err"
    );
    const fails = Number(localStorage.getItem('fails')) + 1;
    localStorage.setItem('fails', fails % 5);
    if (fails >= 5) { localStorage.setItem('lockedUntil', Date.now() + 5 * 60000); say('Too many attempts. Sign in is locked for 5 minutes.', "err"); }
    els.password.value = "";
    els.password.focus();
  }
}

if (window.HMSApi?.enabled()) window.HMSApi.session.clear();
else sessionStorage.removeItem("role");

const SLIDES = [
  "../img/front.svg",
  "../img/bedroom.svg",
  "../img/lounge.svg",
  "../img/parking.svg",
  "../img/pool.svg",
  "../img/pool_2.svg",
  "../img/side.svg",
];
const SLIDE_INTERVAL_MS = 6000;    

function startSlideshow() {
  const layers = document.querySelectorAll("#bg .slide");
  if (layers.length < 2 || SLIDES.length === 0) return;

  // show the first photo right away
  layers[0].style.backgroundImage = `url("${SLIDES[0]}")`;
  layers[0].classList.add("active");

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (SLIDES.length < 2 || reduceMotion) return;   

  let index = 0;     
  let front = 0;    

  setInterval(() => {
    if (document.hidden) return;                   

    index = (index + 1) % SLIDES.length;          
    const back = 1 - front;
    const preload = new Image();

    preload.onload = () => {                   
      layers[back].style.backgroundImage = `url("${SLIDES[index]}")`;
      layers[back].classList.add("active");
      layers[front].classList.remove("active");
      front = back;
    };
    preload.src = SLIDES[index];
  }, SLIDE_INTERVAL_MS);
}

els.toggle.addEventListener("click", togglePassword);
els.form.addEventListener("submit", handleSubmit);
document.addEventListener("DOMContentLoaded", () => {
    startSlideshow();
});