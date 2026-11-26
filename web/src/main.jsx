import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./lib/auth.jsx";
import "./style.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);

// After a new version is published, an open tab may ask for a page-chunk that no longer exists → reload once, silently.
window.addEventListener("vite:preloadError", (e) => { e.preventDefault(); try { if (!sessionStorage.getItem("lp_reloaded")) { sessionStorage.setItem("lp_reloaded", "1"); location.reload(); } } catch { location.reload(); } });

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}