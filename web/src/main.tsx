import { createRoot } from "react-dom/client";
import { Shell } from "./components/Shell";
import { go } from "./lib/route";
import { startSync } from "./lib/store";

startSync();
if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("message", (e) => e.data?.type === "go" && go(e.data.path));
}
createRoot(document.getElementById("root")!).render(<Shell />);
