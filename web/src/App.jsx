import ShortLink from "./pages/ShortLink.jsx";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Suspense, lazy, useEffect } from "react";
import { useAuth } from "./lib/auth.jsx";
import Landing from "./pages/Landing.jsx";
const Studio = lazy(() => import("./pages/Studio.jsx"));
const Viewer = lazy(() => import("./pages/Viewer.jsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.jsx"));
const Admin = lazy(() => import("./pages/Admin.jsx"));
import { Forgot, Login, Register } from "./pages/Auth.jsx";
import Layout from "./components/Layout.jsx";

function Protected({ children }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) return <Layout><p className="center-note" role="status">Loading…</p></Layout>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return children;
}

/** Counts time on site: one small ping every 15 s while the tab is visible. */
function Tracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    let visit = "";
    try { visit = sessionStorage.getItem("lp_visit") || ""; if (!visit) { visit = crypto.randomUUID(); sessionStorage.setItem("lp_visit", visit); } } catch { return; }
    const ping = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/track/ping", { method: "POST", credentials: "same-origin", keepalive: true,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visit, path: location.pathname.replace(/^\/c\/.+/, "/c/•••").slice(0, 200), seconds: 15 }) }).catch(() => {});
    };
    ping();
    const t = setInterval(ping, 15000);
    return () => clearInterval(t);
  }, [pathname]);
  return null;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function NotFound() {
  return (
    <Layout>
      <main className="center-note"><h1>Page not found</h1><a className="btn btn-primary" href="/">Go home</a></main>
    </Layout>
  );
}

export default function App() {
  return (
    <>
      <ScrollTop />
      <Tracker />
      <Suspense fallback={<p className="center-note" role="status">Loading…</p>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/studio" element={<Studio key="new" />} />
        <Route path="/studio/:id" element={<Protected><Studio key="edit" /></Protected>} />
        <Route path="/c/:slug" element={<Viewer />} />
        <Route path="/s/:alias" element={<ShortLink />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </>
  );
}