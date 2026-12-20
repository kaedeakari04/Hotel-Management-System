const $ = (id) => document.getElementById(id);

function toast(message) {
  document.querySelector(".toast")?.remove();
  const element = document.createElement("div");
  element.className = "toast";
  element.setAttribute("role", "status");
  element.textContent = message;
  document.body.append(element);
  window.setTimeout(() => element.remove(), 3500);
}

document.querySelectorAll("[data-soon]").forEach((button) =>
  button.addEventListener("click", () => toast(`${button.dataset.soon}: coming soon`))
);
