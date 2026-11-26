import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Brand } from "./Brand.jsx";
import Particles from "./Particles.jsx";
import { useAuth } from "../lib/auth.jsx";

export default function Layout({ children, particles = true, bare = false }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [menu, setMenu] = useState(false);   // phone menu (hamburger)
  const here = useLocation();
  useEffect(() => { setMenu(false); }, [here.pathname, here.search]);
  const staff = user && (user.role === "moderator" || user.role === "superadmin");

  return (
    <div className="site">
      {particles && <Particles />}
      <header className="header">
        <div className="header-inner">
          <Brand />
          <Link className="nav-cta-mobile" to="/studio">Create<span className="cta-long">&nbsp;a card</span></Link>
          <button type="button" className="nav-toggle" aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} aria-controls="main-nav" onClick={() => setMenu((m) => !m)}>{menu ? "✕" : "☰"}</button>
          <nav id="main-nav" aria-label="Main navigation" className={`nav ${menu ? "open" : ""}`}>
            <NavLink to="/" end>Home</NavLink>
            {user && <NavLink to="/dashboard" end>My cards</NavLink>}
            <NavLink to={user ? "/dashboard?filter=draft" : "/login?next=%2Fdashboard%3Ffilter%3Ddraft"} className={({ isActive }) => (isActive && location.search.includes("draft") ? "active" : "")}>Drafts</NavLink>
            {user === null && <NavLink to="/login">Sign in</NavLink>}
            {user?.role === "guest" && <NavLink to="/register">Create account</NavLink>}
            {user && (
              <button className="nav-link-btn" onClick={async () => {
                if (user.role === "guest" && !window.confirm("You're using Lovely Poison as a guest. If you leave now you can't get your cards back on this device. Create a free account first to keep them.\n\nLeave anyway?")) return;
                await logout(); nav("/");
              }}>
                {user.role === "guest" ? "Leave" : "Sign out"}
              </button>
            )}
            <Link className="nav-cta" to="/studio">Create a card</Link>
          </nav>
        </div>
      </header>
      <div className={bare ? "page-bare" : "page"}>{children}</div>
      <footer className="footer">
        <span className="footer-brand">Lovely Poison</span>
        <span>Made to turn a message into a moment.</span>
      </footer>
    </div>
  );
}