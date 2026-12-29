// Runs before first paint so the page never flashes the wrong theme.
(function () {
  var t = null;
  try {
    t = localStorage.getItem("os:theme");
  } catch (e) {}
  var dark = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0b0b0c" : "#f5f5f4";
})();
