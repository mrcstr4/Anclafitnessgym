import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { decidePayment, getPendingPayments } from "../memberships/membershipPlansApi.js";

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
});

export default function AdminPaymentsPage() {
  const { logout } = useAuth();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadPayments = useCallback(async () => {
    setError("");
    try {
      const result = await getPendingPayments();
      setPayments(result.payments);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  async function review(payment, decision) {
    const note = decision === "reject"
      ? window.prompt("Optional note for the member (leave blank if none):") ?? null
      : "";
    if (note === null) return;

    setBusyId(payment.id);
    setError("");
    setNotice("");
    try {
      await decidePayment(payment.id, decision, note);
      setPayments((current) => current.filter((item) => item.id !== payment.id));
      setNotice(decision === "approve" ? "Payment verified and membership activated." : "Payment rejected.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="admin-plans-shell">
      <header className="site-header">
        <Link className="wordmark" to="/"><span>ANCLA <b>FITNESS</b></span></Link>
        <nav className="header-actions" aria-label="Admin navigation">
          <Link className="button button-quiet" to="/admin">Admin home</Link>
          <Link className="button button-quiet" to="/admin/attendance">Attendance</Link>
          <Link className="button button-quiet" to="/admin/subscriptions">Memberships</Link>
          <Link className="button button-quiet" to="/admin/payment-methods">Payment methods</Link>
          <button className="button button-quiet" onClick={logout} type="button">Sign out</button>
        </nav>
      </header>
      <section className="admin-plans-content">
        <p className="eyebrow">ADMIN · PAYMENT REVIEW</p>
        <h1>Pending payments</h1>
        <p className="plans-intro">Verify the payment outside the app before approving. Approval activates the member’s subscription.</p>
        {error && <p className="plans-error" role="alert">{error}</p>}
        {notice && <p className="plans-notice" role="status">{notice}</p>}
        <section className="plan-list" aria-label="Payments awaiting verification">
          <div className="section-heading">
            <h2>Awaiting review</h2>
            <button className="text-button" onClick={loadPayments} type="button">Refresh</button>
          </div>
          {loading && <p className="plans-message" role="status">Loading payments…</p>}
          {!loading && payments.length === 0 && <p className="plans-message">No payments are waiting for review.</p>}
          <div className="admin-plan-items">
            {payments.map((payment) => (
              <article className="admin-plan-item" key={payment.id}>
                <div className="admin-plan-info">
                  <div className="plan-title-row">
                    <h3>{payment.member?.fullName || "Member account unavailable"}</h3>
                    <span className="plan-status">pending</span>
                  </div>
                  <p>{payment.member?.email || ""}</p>
                  <strong>{payment.plan?.name} · {currency.format(payment.amountCents / 100)}</strong>
                  <p>Method: {payment.paymentMethodName}</p>
                  {payment.transactionReference && <p>Reference: {payment.transactionReference}</p>}
                  {payment.hasProofImage && (
                    <div className="payment-proof-preview">
                      <a href={`/api/v1/admin/payments/${encodeURIComponent(payment.id)}/proof`} rel="noreferrer" target="_blank">
                        <img
                          alt={`Transaction proof submitted by ${payment.member?.fullName || "member"}`}
                          loading="lazy"
                          src={`/api/v1/admin/payments/${encodeURIComponent(payment.id)}/proof`}
                        />
                      </a>
                      <span>Transaction screenshot · click to view full size</span>
                    </div>
                  )}
                  <p>Submitted: {new Date(payment.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</p>
                </div>
                <div className="plan-item-actions">
                  <button className="button button-accent" disabled={busyId === payment.id} onClick={() => review(payment, "approve")} type="button">
                    {busyId === payment.id ? "Saving…" : "Verify payment"}
                  </button>
                  <button className="text-button" disabled={busyId === payment.id} onClick={() => review(payment, "reject")} type="button">
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </section>
    </main>
  );
}
