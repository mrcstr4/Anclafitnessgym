import { Link } from "react-router-dom";

const faqSections = [
  {
    title: "Getting started",
    questions: [
      {
        question: "How do I create an account?",
        answer: "Register with your name, email, and password. Check your email and verify your address before signing in. Verification links expire after 24 hours.",
      },
      {
        question: "How do I choose a membership plan?",
        answer: "Browse the available plans on the membership page. Published plans show their current price and duration.",
      },
    ],
  },
  {
    title: "Membership and payment",
    questions: [
      {
        question: "How do I request a membership?",
        answer: "Sign in, choose a published plan, and submit your membership request. Follow the payment instructions shown for an enabled payment method.",
      },
      {
        question: "When does my membership become active?",
        answer: "A request stays pending while payment is being verified. An admin must confirm the payment before the membership is activated.",
      },
      {
        question: "Do I need to upload payment proof?",
        answer: "Some payment methods require a transaction screenshot. The request form shows whether proof is required for your selected method.",
      },
      {
        question: "Can I renew before my membership expires?",
        answer: "Yes. When an early renewal is approved, it extends from your current membership expiry date.",
      },
      {
        question: "What happens when my membership expires?",
        answer: "Check your membership status and dates from your account. An active membership is required for gym check-in.",
      },
    ],
  },
  {
    title: "Gym check-in",
    questions: [
      {
        question: "How do I check in at the gym?",
        answer: "Open Attendance from your account to show your personal QR code for an admin to scan, or scan the gym's current QR code.",
      },
      {
        question: "Where can I see my check-in history?",
        answer: "Your recent check-ins appear on the Attendance page in your account.",
      },
    ],
  },
];

export default function FAQPage() {
  return (
    <main className="account-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Public navigation">
          <Link className="button button-quiet" to="/plans">Plans</Link>
          <Link className="button button-quiet" to="/facilities">Facilities</Link>
          <Link className="button button-quiet" to="/contact">Contact</Link>
        </nav>
      </header>
      <section className="account-card faq-card" aria-labelledby="faq-title">
        <p className="eyebrow">FREQUENTLY ASKED QUESTIONS</p>
        <h1 id="faq-title">Good to know before you go.</h1>
        <p className="faq-intro">
          Find answers about accounts, memberships, payments, and checking in.
        </p>

        <div className="faq-sections">
          {faqSections.map((section) => (
            <section className="faq-section" key={section.title} aria-label={section.title}>
              <h2>{section.title}</h2>
              <div className="faq-list">
                {section.questions.map((item) => (
                  <details className="faq-item" key={item.question}>
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="account-actions faq-actions">
          <Link className="button button-accent" to="/plans">View membership plans <span aria-hidden="true">→</span></Link>
          <Link className="button button-quiet" to="/contact">Contact the gym <span aria-hidden="true">→</span></Link>
          <Link className="text-link" to="/">Back to home <span aria-hidden="true">→</span></Link>
        </div>
      </section>
    </main>
  );
}
