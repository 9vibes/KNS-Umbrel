// Resolve the palette before the first paint. With no preference, follow the OS.
(() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const key = "fieldbook-appearance";
  let override;
  try {
    override = localStorage.getItem(key);
  } catch {}
  function apply() {
    const dark =
      override === "dark" || (override !== "light" && system.matches);
    root.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').content = dark
      ? "#121215"
      : "#fafafa";
    for (const button of document.querySelectorAll(".theme")) {
      button.title = dark ? "Light Mode" : "Dark Mode";
      button.setAttribute("aria-label", button.title);
    }
  }
  apply();
  system.addEventListener("change", apply);
  window.addEventListener("storage", (e) => {
    if (e.key === key) {
      override = e.newValue;
      apply();
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    apply();
    for (const button of document.querySelectorAll(".theme")) {
      button.onclick = () => {
        override = root.dataset.theme === "dark" ? "light" : "dark";
        try {
          localStorage.setItem(key, override);
        } catch {}
        apply();
      };
    }
  });
})();
