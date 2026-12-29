(() => {
  const storageKey = "foxchase-theme";
  const root = document.documentElement;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let saved = null;
  try {
    const value = localStorage.getItem(storageKey);
    if (value === "light" || value === "dark") saved = value;
  } catch (_) {}

  function apply(theme) {
    saved = theme;
    if (theme) root.dataset.theme = theme;
    else delete root.dataset.theme;
    updateButton();
  }

  function currentTheme() {
    return saved || (media.matches ? "dark" : "light");
  }

  function updateButton() {
    const button = document.querySelector(".theme-toggle");
    if (!button) return;
    const dark = currentTheme() === "dark";
    button.textContent = dark ? "Light mode" : "Dark mode";
    button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    button.setAttribute("aria-pressed", String(dark));
  }

  if (saved) root.dataset.theme = saved;
  else delete root.dataset.theme;

  function mount() {
    const nav = document.querySelector(".navbar .container, .foxchase-header-wrap");
    if (!nav || document.querySelector(".theme-toggle")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "theme-toggle";
    button.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      try { localStorage.setItem(storageKey, next); } catch (_) {}
      apply(next);
    });
    nav.append(button);
    updateButton();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();

  media.addEventListener?.("change", () => {
    if (!saved) updateButton();
  });
  window.addEventListener("storage", event => {
    if (event.key === storageKey) {
      const next = event.newValue === "light" || event.newValue === "dark" ? event.newValue : null;
      apply(next);
    }
  });
})();