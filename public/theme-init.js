(function () {
  try {
    var saved = localStorage.getItem("theme");
    var prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    var theme = saved || (prefersDark ? "dark" : "light");
    if (theme === "dark") document.documentElement.classList.add("dark");
  } catch (_e) {
    // Ignore storage/matchMedia access errors in restricted contexts
  }
})();
(function () {
  try {
    var p = location.pathname;
    if (
      p === "/" ||
      p === "/login" ||
      p === "/signup" ||
      p === "/reset-password" ||
      p === "/verify" ||
      p.indexOf("/verify/") === 0
    ) {
      document.documentElement.setAttribute("data-public-boot", "1");
    }
  } catch (_e) {
    // Ignore location access errors
  }
})();
