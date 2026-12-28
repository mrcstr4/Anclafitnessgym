import { Link } from "react-router-dom";

export default function FAQPage() {
  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions">
          <Link className="button button-quiet" to="/plans">Plans</Link>
          <Link className="button button-quiet" to="/facilities">Facilities</Link>
          <Link className="button button-quiet" to="/contact">Contact</Link>
        </nav>
      </header>
      <section className="account-card" style={{ maxWidth: "800px" }}>
        <p className="eyebrow">FREQUENTLY ASKED QUESTIONS</p>
        <h1>Everything you need to know.</h1>
        
        <div style={{ marginTop: "2rem", display: "grid", gap: "1.5rem" }}>
          <div>
            <h3>How do I sign up for a membership?</h3>
            <p>Create a free account on our portal, choose your preferred membership plan, submit your payment details or proof image, and our admin team will verify and activate your subscription.</p>
          </div>
          <div>
            <h3>How does gym check-in work?</h3>
            <p>Once you have an active subscription, you can display your secure personal QR code from your account page for the admin to scan upon arrival.</p>
          </div>
          <div>
            <h3>Can I renew my membership early?</h3>
            <p>Yes! Early renewals are fully supported and will extend seamlessly from your current subscription expiry date.</p>
          </div>
          <div>
            <h3>What payment methods are accepted?</h3>
            <p>We accept Cash payments at the gym as well as supported digital e-wallets (like GCash) with payment proof upload.</p>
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
