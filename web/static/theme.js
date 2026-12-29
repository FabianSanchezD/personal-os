// Runs before first paint so the page never flashes the wrong theme. lib/theme.ts takes over once the app loads.
(function () {
  // The ids of lib/palettes.ts, without the defaults.
  var palettes = ["paper", "forest", "ocean", "rose", "terracotta", "graphite"];
  var accents = ["indigo", "blue", "teal", "green", "amber", "orange", "red", "pink", "purple"];
  var root = document.documentElement;
  function saved(key, values) {
    try {
      var v = localStorage.getItem(key);
      return values.indexOf(v) < 0 ? null : v;
    } catch (e) {
      return null;
    }
  }
  var mode = saved("os:theme", ["light", "dark"]) || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  var palette = saved("os:palette", palettes);
  var accent = saved("os:accent", accents);
  root.dataset.theme = mode;
  if (palette) root.dataset.palette = palette;
  if (accent) root.dataset.accent = accent;
  var background = getComputedStyle(root).getPropertyValue("--bg").trim();
  if (background) document.querySelector('meta[name="theme-color"]').content = background;
})();
