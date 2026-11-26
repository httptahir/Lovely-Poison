import { Link } from "react-router-dom";
import Layout from "../components/Layout.jsx";

export default function NotFound() {
  return (
    <Layout>
      <main className="container narrow center-page">
        <p className="eyebrow">404</p>
        <h1>This page slipped away.</h1>
        <p className="muted">The link may be wrong, or the card was removed.</p>
        <Link className="btn btn-rose" to="/">Back home</Link>
      </main>
    </Layout>
  );
}
