import { Link } from "react-router-dom";

export default function FacilitiesPage() {
  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions">
          <Link className="button button-quiet" to="/plans">Plans</Link>
          <Link className="button button-quiet" to="/contact">Contact</Link>
          <Link className="button button-quiet" to="/faq">FAQ</Link>
        </nav>
      </header>
      <section className="account-card" style={{ maxWidth: "800px" }}>
        <p className="eyebrow">FACILITIES & EQUIPMENT</p>
        <h1>Built for serious training.</h1>
        <p>Located in Centro 3, San Juan, Mexico, Pampanga, ANCLA Fitness Gym provides a clean, well-maintained space equipped with everything you need for strength and conditioning.</p>
        
        <div style={{ marginTop: "2rem", display: "grid", gap: "1.5rem" }}>
          <div>
            <h3>Free Weights & Benches</h3>
            <p>Full range of dumbbells, Olympic barbells, plates, and adjustable benches for heavy compound and isolation movements.</p>
          </div>
          <div>
            <h3>Resistance & Cable Machines</h3>
            <p>Selectorized weight stacks and cable pulley systems designed to target every muscle group safely and effectively.</p>
          </div>
          <div>
            <h3>Cardio Zone</h3>
            <p>Treadmills and stationary gear to warm up, cool down, or push your conditioning limits.</p>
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
