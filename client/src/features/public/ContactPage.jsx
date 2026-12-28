import { Link } from "react-router-dom";

export default function ContactPage() {
  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions">
          <Link className="button button-quiet" to="/plans">Plans</Link>
          <Link className="button button-quiet" to="/facilities">Facilities</Link>
          <Link className="button button-quiet" to="/faq">FAQ</Link>
        </nav>
      </header>
      <section className="account-card" style={{ maxWidth: "800px" }}>
        <p className="eyebrow">GET IN TOUCH</p>
        <h1>Visit or message us.</h1>
        <p>We are always ready to welcome new members and answer any questions about our gym and community.</p>

        <div style={{ marginTop: "2rem", display: "grid", gap: "1.5rem" }}>
          <div>
            <h3>Location</h3>
            <p>Centro 3, San Juan, Mexico, Pampanga</p>
          </div>
          <div>
            <h3>Facebook Community</h3>
            <p>
              <a className="text-link" href="https://www.facebook.com/profile.php?id=61591301382869" target="_blank" rel="noreferrer">
                Visit our official Facebook page <span aria-hidden="true">→</span>
              </a>
            </p>
          </div>
        </div>

        <div className="account-actions" style={{ marginTop: "2rem" }}>
          <Link className="button button-accent" to="/plans">View membership plans <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/">Back to home <span aria-hidden="true">→</span></Link>
        </div>
      </section>
    </main>
  );
}
